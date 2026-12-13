importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyAHeQs07eC5ciuBjaQggdsrG5GMsXr2bNw",
  authDomain: "sucre-sale-2ae0f.firebaseapp.com",
  projectId: "sucre-sale-2ae0f",
  storageBucket: "sucre-sale-2ae0f.firebasestorage.app",
  messagingSenderId: "140184597797",
  appId: "1:140184597797:web:5dacd50f2b958cb0bd16cc",
  measurementId: "G-51MPD6F530"
});

const messaging = firebase.messaging();

// Manejador de mensajes en segundo plano
messaging.onBackgroundMessage((payload) => {
  console.log('[firebase-messaging-sw.js] Mensaje en segundo plano recibido:', payload);

  // Evitar duplicar la notificación:
  // Si el mensaje incluye objeto 'notification', el SDK compat de Firebase ya lo muestra automáticamente.
  // Solo invocamos showNotification si viene como data-only o sin notification nativo.
  if (!payload.notification) {
    const title = payload.data?.title || 'Sucré Salé';
    const notificationOptions = {
      body: payload.data?.body || payload.data?.text || 'Nueva notificación',
      icon: '/icon-192.png',
      badge: '/icon.svg',
      tag: (payload.data?.type || 'notif') + '-' + (payload.data?.orderId || payload.data?.chatId || Date.now()),
      data: payload.data || {},
      vibrate: [200, 100, 200]
    };

    self.registration.showNotification(title, notificationOptions);
  }
});

// Manejador del click en la notificación (abre o enfoca la PWA)
self.addEventListener('notificationclick', (event) => {
  console.log('[firebase-messaging-sw.js] Click en notificación:', event.notification);
  event.notification.close();

  const data = event.notification.data || {};
  let targetPath = data.url || '/';
  if (!targetPath || targetPath === '/') {
    if (data.orderId) {
      targetPath = `/purchases/${data.orderId}`;
    } else if (data.chatId) {
      targetPath = '/';
    }
  }

  const targetUrl = new URL(targetPath, self.location.origin).href;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url.startsWith(self.location.origin) && 'focus' in client) {
          if ('navigate' in client && targetPath !== '/') {
            client.navigate(targetUrl);
          }
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
