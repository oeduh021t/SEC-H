/* eslint-disable no-restricted-globals */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Recebe o Push do servidor mesmo com o app fechado ou tela bloqueada
self.addEventListener('push', (event) => {
  let dados = {
    titulo: 'SEC-H • Novo Chamado',
    mensagem: 'Há uma nova solicitação de atendimento.',
    url: '/chamados/celular',
    urgente: false,
    tag: 'sech-alerta'
  };

  if (event.data) {
    try {
      dados = { ...dados, ...event.data.json() };
    } catch (_) {
      dados.mensagem = event.data.text();
    }
  }

  const opcoesNotificacao = {
    body: dados.mensagem,
    icon: '/favicon.svg',
    badge: '/favicon.svg',
    tag: dados.urgente ? `urgente-${Date.now()}` : dados.tag,
    renotify: true,
    requireInteraction: true, // Mantém o alerta na tela até o técnico tocar
    vibrate: dados.urgente
      ? [600, 150, 600, 150, 600, 150, 1000]
      : [400, 200, 400],
    data: {
      url: '/chamados/celular',
      urgente: Boolean(dados.urgente)
    },
    actions: [
      { action: 'abrir', title: '📋 Abrir Plantão' }
    ]
  };

  // Avisa qualquer aba aberta do SEC-H para disparar o som alto imediatamente
  const notificarAbasAbertas = self.clients
    .matchAll({ type: 'window', includeUncontrolled: true })
    .then((clients) => {
      clients.forEach((client) => {
        client.postMessage({
          tipo: 'NOVO_PUSH_SECH',
          payload: dados
        });
      });
    });

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(dados.titulo, opcoesNotificacao),
      notificarAbasAbertas
    ])
  );
});

// Ao tocar na notificação, abre ou foca a tela do Modo Celular
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const destino = event.notification.data?.url || '/chamados/celular';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes('/chamados') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(destino);
      }
    })
  );
});