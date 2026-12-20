// Nombre de la tienda para textos de la app (los mails usan STORE_NAME del
// backend, ver backend/app/core/config.py).
export const STORE_NAME = 'VACONYAPA';

// Modo catálogo: el carrito arma un mensaje de WhatsApp en vez de registrar el
// pedido, y se oculta lo que depende de pedidos (checkout, mis pedidos,
// promociones, referidos y sus pantallas de admin). La versión NestJS todavía
// no tiene esos endpoints; con el backend completo, poner `false`.
export const CATALOG_ONLY: boolean = true;

// "¿Olvidaste tu contraseña?" en el login. Poner `true` recién con el SMTP
// configurado en el servidor: sin eso, el mail nunca llega.
export const PASSWORD_RESET_ENABLED: boolean = false;

// Email de contacto público: pie y páginas legales. Vacío = no se muestra.
export const CONTACT_EMAIL = 'vaconyapa72@gmail.com';

// Redes de la tienda, con su ícono en el pie. Las que queden vacías no se
// muestran. WhatsApp no va acá: sale de ADMIN_WHATSAPP (abajo).
export const SOCIAL_LINKS: { label: string; href: string; network: 'instagram' | 'tiktok' | 'facebook' }[] = [
  { label: 'Instagram', href: 'https://www.instagram.com/vacon_yapa', network: 'instagram' },
  { label: 'TikTok', href: 'https://www.tiktok.com/@vaconyapa5', network: 'tiktok' },
  { label: 'Facebook', href: 'https://www.facebook.com/share/1Cm5m21PZd/', network: 'facebook' },
];

// Número de WhatsApp del admin, formato internacional sin "+" ni espacios (ej. 5493811234567).
export const ADMIN_WHATSAPP = '5493415971551';

// Placeholder para productos sin ninguna imagen cargada (ver
// backend/app/modules/products: `ProductRead.image` es "" cuando `images`
// está vacío). Data URI inline: sin pegarle a un servidor externo ni
// depender de un asset del bundle.
export const PRODUCT_IMAGE_PLACEHOLDER =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200">
      <rect width="200" height="200" fill="#f5f5f5"/>
      <path d="M60 130 L90 95 L115 120 L135 90 L150 130 Z" fill="#d4d4d4"/>
      <circle cx="75" cy="75" r="12" fill="#d4d4d4"/>
    </svg>`,
  );
