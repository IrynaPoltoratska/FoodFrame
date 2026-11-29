/* PWA: встановлення на пристрій і робота без інтернету. У версії для claude.ai та при відкритті з диска вимкнено. */
if('serviceWorker' in navigator&&/^https?:$/.test(location.protocol)&&document.querySelector('link[rel=manifest]'))
  addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch((e)=>console.warn('Офлайн-режим недоступний:',e.message)));
