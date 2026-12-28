// Link oculto a la trampa de honeypot (ver middleware.ts). display:none, no
// visibility:hidden — algunos bots sí evalúan visibility antes de seguir un
// link. rel="nofollow" + Disallow en robots.txt (cubierto por el Disallow
// genérico de /api/) para que ningún crawler legítimo lo siga; cualquier
// request real a esta ruta es, por definición, un bot ignorando ambas señales.
export default function HoneypotLink() {
  return (
    <a
      href="/api/internal/trap"
      rel="nofollow"
      aria-hidden="true"
      tabIndex={-1}
      style={{ display: 'none' }}
    >
      Ver más ofertas
    </a>
  )
}
