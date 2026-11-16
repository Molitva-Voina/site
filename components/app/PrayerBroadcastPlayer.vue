<script setup lang="ts">
import {
  closeGuestPrayerConnection,
  closePrayerConnection,
  createGuestPrayerConnection,
  createPrayerConnection,
  getGuestPrayerMediaAccess,
  getPrayerMediaAccess,
  heartbeatGuestPrayerConnection,
  heartbeatPrayerConnection,
  issueGuestPrayerAccess,
  joinPrayerSession,
} from '~/shared/api/prayer'
import type { PrayerMediaAccessDto } from '~/shared/api/types'

const props = defineProps<{
  sessionId: string
  accessToken?: string | null
  initialRole?: string | null
  initialMediaAccessVersion?: string | null
}>()

const emit = defineEmits<{
  joined: []
  roleChange: [role: 'speaker' | 'listener']
}>()

type BroadcastStatus = 'idle' | 'connecting' | 'negotiating' | 'connected' | 'reconnecting' | 'error'

const remoteAudio = ref<HTMLAudioElement | null>(null)
const status = ref<BroadcastStatus>('idle')
const errorMessage = ref('')
const role = ref<'speaker' | 'listener'>(props.initialRole === 'speaker' ? 'speaker' : 'listener')
const microphoneMuted = ref(false)
const metronomeMuted = ref(false)
const audioBlocked = ref(false)
const volume = ref(0.85)
const elapsedSeconds = ref(0)

let connectionId = ''
let guestToken = ''
let mediaAccessVersion = props.initialMediaAccessVersion || ''
let heartbeatTimer: ReturnType<typeof setInterval> | undefined
let pingTimer: ReturnType<typeof setInterval> | undefined
let reconnectTimer: ReturnType<typeof setTimeout> | undefined
let socket: WebSocket | null = null
let peer: RTCPeerConnection | null = null
let metronomePeer: RTCPeerConnection | null = null
let localStream: MediaStream | null = null
let metronomeAudio: HTMLAudioElement | null = null
let reconnectAttempt = 0
let manualDisconnect = false
let mediaGeneration = 0
let elapsedTimer: ReturnType<typeof setInterval> | undefined

const active = computed(() => !['idle', 'error'].includes(status.value))
const elapsedLabel = computed(() => {
  const minutes = Math.floor(elapsedSeconds.value / 60)
  const seconds = elapsedSeconds.value % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
})
const statusText = computed(() => {
  if (status.value === 'connecting') return 'Подключаемся к медиакомнате…'
  if (status.value === 'negotiating') return 'Настраиваем защищённый аудиоканал…'
  if (status.value === 'connected') return role.value === 'speaker' ? 'Вы в эфире и можете говорить' : 'Вы слушаете прямой эфир'
  if (status.value === 'reconnecting') return 'Восстанавливаем соединение…'
  if (status.value === 'error') return errorMessage.value || 'Не удалось подключиться к эфиру'
  return role.value === 'speaker' ? 'Подключитесь, чтобы начать вещание' : 'Подключитесь, чтобы слушать молитву'
})

const clearTimers = () => {
  if (heartbeatTimer) clearInterval(heartbeatTimer)
  if (pingTimer) clearInterval(pingTimer)
  if (reconnectTimer) clearTimeout(reconnectTimer)
  if (elapsedTimer) clearInterval(elapsedTimer)
  heartbeatTimer = undefined
  pingTimer = undefined
  reconnectTimer = undefined
  elapsedTimer = undefined
}

const stopPeer = () => {
  peer?.getSenders().forEach(sender => sender.track?.stop())
  peer?.close()
  peer = null
  metronomePeer?.close()
  metronomePeer = null
  localStream?.getTracks().forEach(track => track.stop())
  localStream = null
  if (remoteAudio.value?.srcObject instanceof MediaStream) {
    remoteAudio.value.srcObject.getTracks().forEach(track => track.stop())
    remoteAudio.value.srcObject = null
  }
  if (metronomeAudio?.srcObject instanceof MediaStream) {
    metronomeAudio.srcObject.getTracks().forEach(track => track.stop())
    metronomeAudio.srcObject = null
  }
}

const stopMedia = () => {
  mediaGeneration += 1
  if (pingTimer) clearInterval(pingTimer)
  pingTimer = undefined
  if (socket) {
    socket.onopen = null
    socket.onmessage = null
    socket.onerror = null
    socket.onclose = null
    socket.close()
    socket = null
  }
  stopPeer()
}

const send = (payload: unknown) => {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload))
}

const iceServers = (access: PrayerMediaAccessDto): RTCIceServer[] => {
  const hostname = new URL(access.websocketUrl).hostname
  return [
    { urls: `stun:${hostname}:3478` },
    {
      urls: [`turn:${hostname}:3478?transport=udp`, `turn:${hostname}:3478?transport=tcp`],
      username: access.coturn_user,
      credential: access.coturn_pass,
    },
  ]
}

const play = async (element: HTMLMediaElement) => {
  try {
    element.volume = volume.value
    await element.play()
    audioBlocked.value = false
  }
  catch {
    audioBlocked.value = true
    errorMessage.value = 'Браузер приостановил звук. Нажмите «Включить звук».'
  }
}

const openMetronome = async (access: PrayerMediaAccessDto, offer: string, generation: number) => {
  if (generation !== mediaGeneration || role.value !== 'speaker') return
  metronomePeer?.close()
  metronomePeer = new RTCPeerConnection({ iceServers: iceServers(access) })
  metronomePeer.onicecandidate = event => {
    if (event.candidate) send({ type: 'iceMtr', candidate: event.candidate.toJSON() })
  }
  metronomePeer.ontrack = event => {
    const stream = event.streams[0]
    if (!stream || !metronomeAudio) return
    metronomeAudio.srcObject = stream
    metronomeAudio.muted = metronomeMuted.value
    void play(metronomeAudio)
  }
  await metronomePeer.setRemoteDescription({ type: 'offer', sdp: offer })
  const answer = await metronomePeer.createAnswer()
  await metronomePeer.setLocalDescription(answer)
  send({ type: 'answerMtr', sdp: answer.sdp })
}

const startWebRtc = async (access: PrayerMediaAccessDto, generation: number) => {
  if (generation !== mediaGeneration) return
  status.value = 'negotiating'
  stopPeer()
  peer = new RTCPeerConnection({ iceServers: iceServers(access) })
  peer.onicecandidate = event => {
    if (event.candidate) send({ type: 'ice', candidate: event.candidate.toJSON() })
  }
  peer.oniceconnectionstatechange = () => {
    if (!peer || generation !== mediaGeneration) return
    if (['connected', 'completed'].includes(peer.iceConnectionState)) {
      status.value = 'connected'
      reconnectAttempt = 0
    }
    if (peer.iceConnectionState === 'failed') scheduleReconnect()
  }
  peer.ontrack = event => {
    const stream = event.streams[0]
    if (!stream || !remoteAudio.value) return
    remoteAudio.value.srcObject = stream
    void play(remoteAudio.value)
  }

  if (role.value === 'speaker') {
    try {
      localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      localStream.getAudioTracks().forEach(track => {
        track.enabled = !microphoneMuted.value
        peer?.addTrack(track, localStream!)
      })
    }
    catch {
      throw new Error('Для вещания разрешите сайту доступ к микрофону')
    }
  }
  else {
    peer.addTransceiver('audio', { direction: 'recvonly' })
  }

  const offer = await peer.createOffer({ offerToReceiveAudio: true })
  await peer.setLocalDescription(offer)
  send({ type: 'offer', sdp: offer.sdp })
}

const scheduleReconnect = () => {
  if (manualDisconnect || !connectionId || reconnectTimer) return
  status.value = 'reconnecting'
  const delay = Math.min(15_000, 1000 * 2 ** reconnectAttempt)
  reconnectAttempt += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined
    void openMedia().catch(handleFailure)
  }, delay)
}

const handleFailure = (error: unknown) => {
  errorMessage.value = error instanceof Error ? error.message : 'Не удалось подключиться к эфиру'
  if (connectionId && !manualDisconnect) scheduleReconnect()
  else status.value = 'error'
}

const openMedia = async () => {
  if (!connectionId || manualDisconnect) return
  stopMedia()
  const generation = mediaGeneration
  status.value = reconnectAttempt ? 'reconnecting' : 'connecting'
  const access = guestToken
    ? await getGuestPrayerMediaAccess(props.sessionId, connectionId, guestToken)
    : await getPrayerMediaAccess(props.accessToken!, props.sessionId, connectionId)
  if (generation !== mediaGeneration || manualDisconnect) return
  role.value = access.role
  emit('roleChange', access.role)

  await new Promise<void>((resolve, reject) => {
    let joined = false
    let metronomeHandled = false
    const ws = new WebSocket(access.websocketUrl)
    socket = ws
    ws.onopen = () => {
      if (generation !== mediaGeneration) return
      pingTimer = setInterval(() => send({ type: 'ping' }), 25_000)
      send({ type: 'join', roomID: access.roomID, pin: access.pin })
    }
    ws.onmessage = event => {
      void (async () => {
        const message = JSON.parse(String(event.data)) as Record<string, unknown>
        if (message.status === 'error') throw new Error(String(message.msg || 'Медиасервер отклонил подключение'))
        if (message.type === 'pong') return
        if (message.type === 'answer' && typeof message.sdp === 'string' && peer) {
          await peer.setRemoteDescription({ type: 'answer', sdp: message.sdp })
          status.value = 'connected'
          errorMessage.value = ''
          reconnectAttempt = 0
          resolve()
          return
        }
        if (message.type === 'ice' && message.candidate && peer) {
          await peer.addIceCandidate(message.candidate as RTCIceCandidateInit).catch(() => undefined)
          return
        }
        if (message.type === 'iceMtr' && message.candidate && metronomePeer) {
          await metronomePeer.addIceCandidate(message.candidate as RTCIceCandidateInit).catch(() => undefined)
          return
        }
        if (message.type === 'offerMtr' && typeof message.sdp === 'string' && !metronomeHandled) {
          metronomeHandled = true
          await openMetronome(access, message.sdp, generation)
          return
        }
        if (message.status === 'success' && !message.type && !joined) {
          joined = true
          await startWebRtc(access, generation)
          if (typeof message.offerMtr === 'string' && !metronomeHandled) {
            metronomeHandled = true
            await openMetronome(access, message.offerMtr, generation)
          }
        }
      })().catch(reject)
    }
    ws.onerror = () => reject(new Error('Нет соединения с медиасервером'))
    ws.onclose = () => {
      if (generation === mediaGeneration && !manualDisconnect) scheduleReconnect()
    }
  })
}

const heartbeat = async () => {
  if (!connectionId || manualDisconnect) return
  try {
    if (guestToken) {
      await heartbeatGuestPrayerConnection(props.sessionId, connectionId, guestToken)
      return
    }
    const current = await heartbeatPrayerConnection(props.accessToken!, props.sessionId, connectionId)
    const roleChanged = current.voiceRole !== role.value
    const versionChanged = Boolean(mediaAccessVersion && current.mediaAccessVersion !== mediaAccessVersion)
    mediaAccessVersion = current.mediaAccessVersion
    if (roleChanged) {
      role.value = current.voiceRole
      emit('roleChange', current.voiceRole)
    }
    if (roleChanged || versionChanged) await openMedia()
  }
  catch (error) {
    handleFailure(error)
  }
}

const connect = async () => {
  if (active.value) return
  manualDisconnect = false
  errorMessage.value = ''
  status.value = 'connecting'
  try {
    const connection = props.accessToken
      ? await (async () => {
          await joinPrayerSession(props.accessToken!, props.sessionId)
          emit('joined')
          return await createPrayerConnection(props.accessToken!, props.sessionId)
        })()
      : await (async () => {
          const admission = await issueGuestPrayerAccess(props.sessionId)
          guestToken = admission.guestToken
          return await createGuestPrayerConnection(props.sessionId, guestToken)
        })()
    connectionId = connection.connectionId
    heartbeatTimer = setInterval(() => { void heartbeat() }, Math.max(5, connection.heartbeatIntervalSeconds) * 1000)
    await openMedia()
  }
  catch (error) {
    await disconnect()
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось подключиться к эфиру'
    status.value = 'error'
  }
}

const disconnect = async (closeRemote = true) => {
  manualDisconnect = true
  clearTimers()
  stopMedia()
  const activeConnectionId = connectionId
  const activeGuestToken = guestToken
  connectionId = ''
  guestToken = ''
  reconnectAttempt = 0
  if (closeRemote && activeConnectionId) {
    if (activeGuestToken) {
      await closeGuestPrayerConnection(props.sessionId, activeConnectionId, activeGuestToken).catch(() => undefined)
    }
    else if (props.accessToken) {
      await closePrayerConnection(props.accessToken, props.sessionId, activeConnectionId).catch(() => undefined)
    }
  }
  status.value = 'idle'
}

const toggleMicrophone = () => {
  microphoneMuted.value = !microphoneMuted.value
  localStream?.getAudioTracks().forEach(track => { track.enabled = !microphoneMuted.value })
}

const toggleMetronome = () => {
  metronomeMuted.value = !metronomeMuted.value
  if (metronomeAudio) metronomeAudio.muted = metronomeMuted.value
}

const changeVolume = (event: Event) => {
  volume.value = Number((event.target as HTMLInputElement).value)
  if (remoteAudio.value) remoteAudio.value.volume = volume.value
}

const resumeAudio = async () => {
  if (!remoteAudio.value) return
  await play(remoteAudio.value)
}

watch(status, value => {
  if (elapsedTimer) {
    clearInterval(elapsedTimer)
    elapsedTimer = undefined
  }
  if (value === 'connected') {
    elapsedSeconds.value = 0
    elapsedTimer = setInterval(() => { elapsedSeconds.value += 1 }, 1000)
  }
})

watch(() => props.initialRole, (value) => {
  if (!connectionId) role.value = value === 'speaker' ? 'speaker' : 'listener'
})

onMounted(() => {
  metronomeAudio = new Audio()
  metronomeAudio.autoplay = true
})

onBeforeUnmount(() => {
  void disconnect()
  metronomeAudio = null
})
</script>

<template>
  <section class="broadcast-player" :class="[`broadcast-player--${status}`, { 'broadcast-player--speaker': role === 'speaker' }]">
    <header class="broadcast-player__status">
      <span class="broadcast-player__live-dot" aria-hidden="true" />
      <div>
        <strong>{{ role === 'speaker' ? 'Студия ведущего' : 'Прямой эфир' }}</strong>
        <span>{{ statusText }}</span>
      </div>
      <time v-if="status === 'connected'">{{ elapsedLabel }}</time>
    </header>

    <div class="broadcast-player__stage" aria-hidden="true">
      <span class="broadcast-player__halo broadcast-player__halo--outer" />
      <span class="broadcast-player__halo broadcast-player__halo--inner" />
      <span class="broadcast-player__emblem"><img src="/icons/logo-cross.svg" alt="" width="38" height="50"></span>
      <span class="broadcast-player__wave">
        <i v-for="bar in 17" :key="bar" :style="{ '--bar': bar }" />
      </span>
    </div>

    <audio ref="remoteAudio" class="visually-hidden" autoplay playsinline />

    <div class="broadcast-player__console">
      <AppButton v-if="!active" class="broadcast-player__connect" :disabled="status === 'connecting'" @click="connect">
        <span aria-hidden="true">{{ role === 'speaker' ? '●' : '▶' }}</span>
        {{ role === 'speaker' ? 'Выйти в эфир' : 'Слушать трансляцию' }}
      </AppButton>
      <template v-else>
        <button
          v-if="role === 'speaker'"
          class="broadcast-player__control"
          :class="{ active: !microphoneMuted }"
          type="button"
          :aria-pressed="!microphoneMuted"
          @click="toggleMicrophone"
        ><span aria-hidden="true">◉</span>{{ microphoneMuted ? 'Включить микрофон' : 'Микрофон включён' }}</button>
        <button
          v-if="role === 'speaker'"
          class="broadcast-player__control"
          :class="{ active: !metronomeMuted }"
          type="button"
          :aria-pressed="!metronomeMuted"
          @click="toggleMetronome"
        ><span aria-hidden="true">♩</span>{{ metronomeMuted ? 'Включить метроном' : 'Метроном включён' }}</button>
        <button v-if="audioBlocked" class="broadcast-player__control active" type="button" @click="resumeAudio"><span aria-hidden="true">▶</span>Включить звук</button>
        <label class="broadcast-player__volume">
          <span aria-hidden="true">◖</span>
          <span class="visually-hidden">Громкость</span>
          <input :value="volume" type="range" min="0" max="1" step="0.05" @input="changeVolume">
        </label>
        <button class="broadcast-player__leave" type="button" @click="disconnect()">Завершить подключение</button>
      </template>
    </div>

    <p v-if="errorMessage" class="broadcast-player__message" :class="{ 'broadcast-player__message--error': status === 'error' }">
      {{ errorMessage }}
    </p>
  </section>
</template>
