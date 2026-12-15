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
  legacy?: boolean
  autoConnect?: boolean
}>()

const emit = defineEmits<{
  joined: []
  roleChange: [role: 'speaker' | 'listener']
  stateChange: [state: {
    status: BroadcastStatus
    statusText: string
    active: boolean
    connected: boolean
    role: 'speaker' | 'listener'
    microphoneMuted: boolean
    outputMuted: boolean
    metronomeMuted: boolean
    audioBlocked: boolean
    elapsedLabel: string
  }]
}>()

type BroadcastStatus = 'idle' | 'connecting' | 'negotiating' | 'connected' | 'reconnecting' | 'error'

const remoteAudio = ref<HTMLAudioElement | null>(null)
const visualizerCanvas = ref<HTMLCanvasElement | null>(null)
const status = ref<BroadcastStatus>('idle')
const errorMessage = ref('')
const role = ref<'speaker' | 'listener'>(props.initialRole === 'speaker' ? 'speaker' : 'listener')
const microphoneMuted = ref(false)
const outputMuted = ref(false)
const metronomeMuted = ref(false)
const audioBlocked = ref(false)
const volume = ref(0.85)
const elapsedSeconds = ref(0)

type Attempt = { session: string, token?: string | null, guest: string, id: string, checking?: boolean, ttl?: number }
let activeAttempt: Attempt | undefined
let endNegotiation: (() => void) | undefined
let mediaAccessVersion = props.initialMediaAccessVersion || ''
let expiryTimer: ReturnType<typeof setTimeout> | undefined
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
let audioContext: AudioContext | null = null
let analyser: AnalyserNode | null = null
let visualizerFrame = 0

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

const emitState = () => emit('stateChange', {
  status: status.value,
  statusText: statusText.value,
  active: active.value,
  connected: status.value === 'connected',
  role: role.value,
  microphoneMuted: microphoneMuted.value,
  outputMuted: outputMuted.value,
  metronomeMuted: metronomeMuted.value,
  audioBlocked: audioBlocked.value,
  elapsedLabel: elapsedLabel.value,
})

const stopVisualizer = () => {
  if (visualizerFrame) cancelAnimationFrame(visualizerFrame)
  visualizerFrame = 0
  analyser?.disconnect()
  analyser = null
  void audioContext?.close().catch(() => undefined)
  audioContext = null
  const canvas = visualizerCanvas.value
  const context = canvas?.getContext('2d')
  if (canvas && context) context.clearRect(0, 0, canvas.width, canvas.height)
}

const startVisualizer = (stream: MediaStream) => {
  stopVisualizer()
  const canvas = visualizerCanvas.value
  if (!canvas) return
  audioContext = new AudioContext()
  const source = audioContext.createMediaStreamSource(stream)
  analyser = audioContext.createAnalyser()
  analyser.fftSize = 256
  source.connect(analyser)
  const samples = new Uint8Array(analyser.frequencyBinCount)
  const draw = () => {
    if (!analyser || !visualizerCanvas.value) return
    const target = visualizerCanvas.value
    const bounds = target.getBoundingClientRect()
    const ratio = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(bounds.width * ratio))
    const height = Math.max(1, Math.round(bounds.height * ratio))
    if (target.width !== width || target.height !== height) {
      target.width = width
      target.height = height
    }
    const context = target.getContext('2d')
    if (!context) return
    analyser.getByteFrequencyData(samples)
    context.clearRect(0, 0, width, height)
    const barWidth = Math.max(2 * ratio, width / samples.length - ratio)
    samples.forEach((sample, index) => {
      const barHeight = Math.max(2 * ratio, (sample / 255) * height * .82)
      context.fillStyle = `hsl(${205 + (sample / 255) * 24} 74% ${48 + (sample / 255) * 8}%)`
      context.fillRect(index * (barWidth + ratio), height - barHeight, barWidth, barHeight)
    })
    visualizerFrame = requestAnimationFrame(draw)
  }
  draw()
}

const clearTimers = () => {
  if (expiryTimer) clearTimeout(expiryTimer)
  expiryTimer = undefined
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
  stopVisualizer()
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
  endNegotiation?.()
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
    element.muted = outputMuted.value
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
  const metronome = metronomePeer
  metronomePeer.onicecandidate = event => {
    if (generation !== mediaGeneration || metronomePeer !== metronome) return
    if (event.candidate) send({ type: 'iceMtr', candidate: event.candidate.toJSON() })
  }
  metronomePeer.ontrack = event => {
    if (generation !== mediaGeneration || metronomePeer !== metronome) return
    const stream = event.streams[0]
    if (!stream || !metronomeAudio) return
    metronomeAudio.srcObject = stream
    metronomeAudio.muted = metronomeMuted.value
    void play(metronomeAudio)
  }
  await metronomePeer.setRemoteDescription({ type: 'offer', sdp: offer })
  if (generation !== mediaGeneration || metronomePeer !== metronome) return
  const answer = await metronomePeer.createAnswer()
  if (generation !== mediaGeneration || metronomePeer !== metronome) return
  await metronomePeer.setLocalDescription(answer)
  if (generation !== mediaGeneration || metronomePeer !== metronome) return
  send({ type: 'answerMtr', sdp: answer.sdp })
}

const startWebRtc = async (access: PrayerMediaAccessDto, generation: number) => {
  if (generation !== mediaGeneration) return
  status.value = 'negotiating'
  stopPeer()
  peer = new RTCPeerConnection({ iceServers: iceServers(access) })
  const negotiating = peer
  peer.onicecandidate = event => {
    if (generation !== mediaGeneration || peer !== negotiating) return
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
    if (generation !== mediaGeneration || peer !== negotiating) return
    const stream = event.streams[0]
    if (!stream || !remoteAudio.value) return
    remoteAudio.value.srcObject = stream
    startVisualizer(stream)
    void play(remoteAudio.value)
  }

  if (role.value === 'speaker') {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      if (generation !== mediaGeneration || peer !== negotiating) {
        stream.getTracks().forEach(track => track.stop())
        return
      }
      localStream = stream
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
  if (generation !== mediaGeneration || peer !== negotiating) return
  await peer.setLocalDescription(offer)
  if (generation !== mediaGeneration || peer !== negotiating) return
  send({ type: 'offer', sdp: offer.sdp })
}

const scheduleReconnect = () => {
  if (manualDisconnect || !activeAttempt?.id || reconnectTimer) return
  status.value = 'reconnecting'
  const delay = Math.min(15_000, 1000 * 2 ** reconnectAttempt)
  reconnectAttempt += 1
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined
    const attempt = activeAttempt
    void openMedia().catch(error => { if (attempt === activeAttempt) handleFailure(error) })
  }, delay)
}

const handleFailure = (error: unknown) => {
  errorMessage.value = error instanceof Error ? error.message : 'Не удалось подключиться к эфиру'
  const failure = error as { status?: number, code?: string, message?: string } | null
  if ([401, 403, 404, 410].includes(failure?.status ?? 0)
    || (failure?.status === 409 && failure.code !== 'MEDIA_ROOM_NOT_READY')) {
    void disconnect(false)
    errorMessage.value = failure?.message ?? 'Доступ к эфиру завершён'
    status.value = 'error'
    return
  }
  if (activeAttempt?.id && !manualDisconnect) scheduleReconnect()
  else status.value = 'error'
}

const openMedia = async () => {
  if (!activeAttempt?.id || manualDisconnect) return
  stopMedia()
  const generation = mediaGeneration
  status.value = reconnectAttempt ? 'reconnecting' : 'connecting'
  const { session, id, token, guest } = activeAttempt
  const access = guest
    ? await getGuestPrayerMediaAccess(session, id, guest)
    : await getPrayerMediaAccess(token!, session, id)
  if (generation !== mediaGeneration || manualDisconnect) return
  role.value = access.role
  emit('roleChange', access.role)

  await new Promise<void>((resolve, reject) => {
    let joined = false
    let metronomeHandled = false
    const ws = new WebSocket(access.websocketUrl)
    socket = ws
    let settled = false
    const finish = (error?: unknown) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      endNegotiation = undefined
      if (error) reject(error)
      else resolve()
    }
    const timer = setTimeout(() => finish(new Error('Время подключения к медиасерверу истекло')), 20_000)
    endNegotiation = () => finish()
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
          if (generation !== mediaGeneration) return
          status.value = 'connected'
          errorMessage.value = ''
          reconnectAttempt = 0
          finish()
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
      })().catch(finish)
    }
    ws.onerror = () => finish(new Error('Нет соединения с медиасервером'))
    ws.onclose = () => {
      if (!settled) finish(new Error('Медиасервер закрыл соединение'))
      else if (generation === mediaGeneration && !manualDisconnect) scheduleReconnect()
    }
  })
}

const renewPresence = (attempt: Attempt) => {
  if (attempt !== activeAttempt || !attempt.ttl) return
  if (expiryTimer) clearTimeout(expiryTimer)
  expiryTimer = setTimeout(() => {
    if (attempt === activeAttempt) handleFailure({ status: 410, message: 'Срок подключения истёк' })
  }, attempt.ttl * 1000)
}

const heartbeat = async (attempt: Attempt) => {
  if (attempt !== activeAttempt || attempt.checking) return
  const { session, id, token, guest } = attempt
  if (!activeAttempt?.id || manualDisconnect) return
  attempt.checking = true
  try {
    if (guest) {
      await heartbeatGuestPrayerConnection(session, id, guest)
      renewPresence(attempt)
      return
    }
    const current = await heartbeatPrayerConnection(token!, session, id)
    if (attempt !== activeAttempt) return
    renewPresence(attempt)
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
    if (attempt === activeAttempt) handleFailure(error)
  }
  finally { attempt.checking = false }
}

const closeAttempt = async ({ session, token, guest, id }: Attempt) => {
  if (!id) return
  if (guest) await closeGuestPrayerConnection(session, id, guest).catch(() => undefined)
  else if (token) await closePrayerConnection(token, session, id).catch(() => undefined)
}

const connect = async () => {
  if (active.value || activeAttempt) return
  const attempt: Attempt = { session: props.sessionId, token: props.accessToken, guest: '', id: '' }
  activeAttempt = attempt
  manualDisconnect = false
  errorMessage.value = ''
  status.value = 'connecting'
  const { session, token } = attempt
  try {
    if (token) {
      await joinPrayerSession(token, session)
      if (attempt !== activeAttempt) return
      emit('joined')
    }
    else {
      attempt.guest = (await issueGuestPrayerAccess(session)).guestToken
    }
    if (attempt !== activeAttempt) return
    const connection = token
      ? await createPrayerConnection(token, session)
      : await createGuestPrayerConnection(session, attempt.guest)
    attempt.id = connection.connectionId
    if (attempt !== activeAttempt) return await closeAttempt(attempt)
    attempt.ttl = connection.presenceTtlSeconds
    renewPresence(attempt)
    heartbeatTimer = setInterval(() => { void heartbeat(attempt) }, Math.max(5, connection.heartbeatIntervalSeconds) * 1000)
    await openMedia()
  }
  catch (error) {
    if (attempt !== activeAttempt) return
    const closing = disconnect()
    errorMessage.value = error instanceof Error ? error.message : 'Не удалось подключиться к эфиру'
    status.value = 'error'
    await closing
  }
}

const disconnect = async (closeRemote = true) => {
  const attempt = activeAttempt
  activeAttempt = undefined
  manualDisconnect = true
  clearTimers()
  stopMedia()
  reconnectAttempt = 0
  status.value = 'idle'
  if (closeRemote && attempt) await closeAttempt(attempt)
}

const toggleMicrophone = () => {
  microphoneMuted.value = !microphoneMuted.value
  localStream?.getAudioTracks().forEach(track => { track.enabled = !microphoneMuted.value })
}

const toggleOutput = () => {
  outputMuted.value = !outputMuted.value
  if (remoteAudio.value) remoteAudio.value.muted = outputMuted.value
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

watch(
  [status, statusText, active, role, microphoneMuted, outputMuted, metronomeMuted, audioBlocked, elapsedLabel],
  emitState,
  { immediate: true },
)

watch(() => props.initialRole, (value) => {
  if (!activeAttempt?.id) role.value = value === 'speaker' ? 'speaker' : 'listener'
})

watch(() => props.sessionId, () => { void disconnect() })

onMounted(() => {
  metronomeAudio = new Audio()
  metronomeAudio.autoplay = true
  if (props.autoConnect) void connect()
})

onBeforeUnmount(() => {
  void disconnect()
  metronomeAudio = null
})

defineExpose({ connect, disconnect, toggleMicrophone, toggleOutput, toggleMetronome, resumeAudio })
</script>

<template>
  <div v-if="legacy" class="legacy-live-audio" :class="`legacy-live-audio--${status}`">
    <audio ref="remoteAudio" class="visually-hidden" autoplay playsinline />
    <canvas ref="visualizerCanvas" aria-hidden="true" />
    <div v-if="!active" class="legacy-live-audio__connect">
      <button type="button" :disabled="status === 'connecting'" @click="connect">
        {{ status === 'connecting' ? 'Подключение…' : role === 'speaker' ? 'Выйти в эфир' : 'Слушать эфир' }}
      </button>
    </div>
    <button v-if="audioBlocked" class="legacy-live-audio__resume" type="button" @click="resumeAudio">Включить звук</button>
    <p v-if="errorMessage" class="legacy-live-audio__error" role="alert">{{ errorMessage }}</p>
  </div>

  <section v-else class="broadcast-player" :class="[`broadcast-player--${status}`, { 'broadcast-player--speaker': role === 'speaker' }]">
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
