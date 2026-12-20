<template>
  <svg class="home-landscape" viewBox="0 0 480 224" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="chapel-sky" x1="0%" x2="0%" y1="0%" y2="100%">
        <stop stop-color="#f8dca6" /><stop offset="1" stop-color="#f3e7d4" />
      </linearGradient>
      <linearGradient id="chapel-gold"><stop stop-color="#b6813c"/><stop offset=".35" stop-color="#ffe4a0"/><stop offset=".6" stop-color="#eab961"/><stop offset="1" stop-color="#ab733b"/></linearGradient>
      <g id="home-tree"><path fill="currentColor" d="M0-85-10-53-5-55-15-30-9-33-22-5 0 0 21-5 9-33 15-30 5-55 10-53Z" /><path d="M0-70V3" stroke="currentColor" stroke-width="3" /></g>
      <g id="home-tower">
        <path d="M0-88v22m-6-15H6m-10 7 8 4" stroke="#ad7d39" stroke-width="1.8" />
        <path d="M-12-34C-25-49-5-55 0-68 5-55 25-49 12-34Z" fill="url(#chapel-gold)"/>
        <path d="M0-68Q-12-46-5-34M0-68Q13-46 6-34" stroke="#fff1bd" opacity=".8"/>
        <path d="M-13-34H13V0H-13Z" fill="#fffcf2"/><path d="M4-34H13V0H4Z" fill="#ced4e6"/>
        <path d="M-15-34H15M-16-29H16M-14-3H14" stroke="#6476a4" stroke-width="3" />
        <path d="M-9-10V-21q2-6 4 0v11M-2-10V-21q2-6 4 0v11M6-10V-21q2-6 4 0v11" fill="#526592"/>
      </g>
    </defs>
    <circle cx="305" cy="127" r="115" stroke="#edd8ae" opacity=".7"/>
    <circle cx="305" cy="127" r="100" fill="url(#chapel-sky)" />
    <g fill="#fff" opacity=".82"><path d="M72 99q8-10 32-10c8-24 47-25 57 0q28-3 40 10Z"/><path d="M332 75q8-8 32-9c5-18 39-39 62-6q24-2 45 15Z"/></g>
    <path d="M50 198Q136 108 263 141T480 92V224H50Z" fill="#c6d6e5" />
    <path d="M4 224q109-87 208-62t268-32v94Z" fill="#98afd0"/>
    <g color="#879fc3">
      <use href="#home-tree" transform="translate(178 197) scale(.8)"/><use href="#home-tree" transform="translate(143 197) scale(.57)"/><use href="#home-tree" transform="translate(409 197) scale(1.05)"/>
    </g>
    <use href="#home-tower" transform="translate(235 135) scale(.82)"/>
    <use href="#home-tower" transform="translate(355 135) scale(.82)"/>
    <use href="#home-tower" transform="translate(295 119) scale(1.23)"/>
    <path d="M210 139h171v57H210Z" fill="#fff9ed"/><path d="M235 139h19v53h-19zm119 0h27v52h-27z" fill="#d2d7e8"/>
    <path d="m202 141 31-16 31 16zm122 0 31-16 31 16z" fill="#4a6090"/>
    <path d="M258 188v-57q37-48 74 0v57" fill="#fffdf3"/>
    <path d="M248 140q45-70 94 0L295 91z" fill="#3c507c"/>
    <path d="M258 137q37-53 74 0" stroke="#acbdd6" stroke-width="4"/>
    <g fill="#5b70a0">
      <path v-for="x in [216, 229, 244, 267, 315, 339, 352, 366]" :key="x" :transform="'translate(' + x + ' 0)'" d="M0 164v-13q3.5-9 7 0v13Z"/>
      <path d="M285 187v-28a10 10 0 0 1 20 0v28Z"/><circle cx="295" cy="134" r="7"/>
    </g>
    <path d="M0 224q98-19 194-39c112-24 156 14 286-12v51Z" fill="#687fa6"/>
    <path d="M246 180q85-6 147 12t87 4v28H128Z" fill="#536b95"/>
    <path d="M291 179q-29 12 7 20t-6 25h-55q78-16 40-23t14-22" fill="#bcc9de"/>
    <g color="#536b95"><use href="#home-tree" transform="translate(191 205) scale(1.05)"/><use href="#home-tree" transform="translate(155 214) scale(.8)"/></g>
    <g color="#3f567f"><use href="#home-tree" transform="translate(428 210) scale(1.25)"/><use href="#home-tree" transform="translate(463 219) scale(1.7)"/><use href="#home-tree" transform="translate(386 208) scale(.8)"/></g>
    <path d="M73 224q93-49 178 0m80 0q81-58 149-22v22" fill="#3f567f"/>
    <g stroke="#8294b6" stroke-width="2" stroke-linecap="round">
      <path d="M125 54q9-2 14 6 3-10 12-11m30-13q7-2 12 5 2-7 10-9m-22 35q5-2 9 3 3-6 8-6"/>
    </g>
  </svg>
</template>
