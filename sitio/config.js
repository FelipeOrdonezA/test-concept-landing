// Datos públicos de PostHog. Aquí NUNCA va la clave personal (phx_...), que solo se guarda como secreto en GitHub.
window.LANDING = {
  token: '',                            // Project token: empieza por phc_
  host: 'https://us.i.posthog.com',     // Si el proyecto está en Europa: https://eu.i.posthog.com
  proyecto: '',                         // Número del proyecto (Project ID)
  encuestas: {                          // ID de cada encuesta creada en PostHog
    votos: '',
    encuesta: '',
    contacto: ''
  },
  version: '1'
};
