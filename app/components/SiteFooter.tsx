export default function SiteFooter({ extra }: { extra?: React.ReactNode }) {
  return (
    <footer className="bg-slate-900 text-slate-400 pb-24">
      {extra}
      <div className="max-w-5xl mx-auto px-6 py-10">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-8 mb-10">
          <div>
            <p className="text-white font-black text-sm mb-3">PromoAR</p>
            <ul className="space-y-2 text-xs">
              <li><a href="/como-funciona" className="hover:text-white transition-colors">Cómo funciona</a></li>
              <li><a href="/faq" className="hover:text-white transition-colors">Preguntas frecuentes</a></li>
              <li><a href="/quienes-somos" className="hover:text-white transition-colors">Quiénes somos</a></li>
            </ul>
          </div>
          <div>
            <p className="text-white font-black text-sm mb-3">Legal</p>
            <ul className="space-y-2 text-xs">
              <li><a href="/privacidad" className="hover:text-white transition-colors">Política de privacidad</a></li>
              <li><a href="/terminos" className="hover:text-white transition-colors">Términos y condiciones</a></li>
            </ul>
          </div>
          <div>
            <p className="text-white font-black text-sm mb-3">Contacto</p>
            <ul className="space-y-2 text-xs">
              <li><a href="/contacto" className="hover:text-white transition-colors">Contactanos</a></li>
            </ul>
          </div>
          <div>
            <p className="text-white font-black text-sm mb-3">Seguinos</p>
            <div className="flex gap-3 mt-1">
              <a href="https://facebook.com/promoar" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-white transition-colors" title="Facebook">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/></svg>
              </a>
              <a href="https://instagram.com/promoar" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-white transition-colors" title="Instagram">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
              </a>
              <a href="https://x.com/promoar" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-white transition-colors" title="X (Twitter)">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
              </a>
              <a href="https://tiktok.com/@promoar" target="_blank" rel="noopener noreferrer" className="text-slate-400 hover:text-white transition-colors" title="TikTok">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.33 6.33 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.19 8.19 0 0 0 4.79 1.53V6.75a4.85 4.85 0 0 1-1.02-.06z"/></svg>
              </a>
            </div>
          </div>
        </div>
        <div className="border-t border-slate-800 pt-6 text-center text-xs">
          <p>© 2026 PromoAR. Todos los derechos reservados.</p>
        </div>
      </div>
    </footer>
  )
}
