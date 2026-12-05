/* Foto leve somente para a ficha pública. */
(() => {
  const jpeg = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/;
  const limite = 'data:image/jpeg;base64,'.length + Math.floor(100000 / 3) * 4;
  const cabe = foto => typeof foto === 'string' && foto.length <= limite && jpeg.test(foto);
  const carregar = src => new Promise(resolve => {
    const img = new Image();
    let prazo;
    const fim = valor => { clearTimeout(prazo); img.onload = img.onerror = null; resolve(valor); };
    img.onload = () => fim(img);
    img.onerror = () => fim(null);
    prazo = setTimeout(() => fim(null), 5000);
    img.src = src;
  });

  async function preparar(foto, visivel, anterior = {}) {
    const campos = { foto_publica_visivel: visivel, foto_publica_leve: null };
    if (!visivel || !foto) return campos;
    if (anterior.foto === foto && cabe(anterior.foto_publica_leve))
      return { ...campos, foto_publica_leve: anterior.foto_publica_leve };

    let copia = null;
    // Só dados de imagem locais. Não baixa endereços externos.
    if (typeof foto === 'string' && /^data:image\/(?:jpeg|png|webp|gif|avif);base64,[A-Za-z0-9+/]+={0,2}$/.test(foto)) {
      const img = await carregar(foto);
      if (img && img.naturalWidth && img.naturalHeight) {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        if (ctx) {
          for (const [borda, q] of [[600,.8],[480,.75],[360,.67],[240,.6]]) {
            const s = Math.min(1, borda / Math.max(img.naturalWidth, img.naturalHeight));
            canvas.width = Math.max(1, Math.round(img.naturalWidth * s));
            canvas.height = Math.max(1, Math.round(img.naturalHeight * s));
            ctx.fillStyle = '#fff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const candidata = canvas.toDataURL('image/jpeg', q);
            if (cabe(candidata)) { copia = candidata; break; }
          }
        }
      }
    }
    // Mantém registros legados. Uma nova foto que não pode ser convertida
    // ainda pode ficar só nos documentos se o tutor desmarcar a opção.
    if (!copia && (foto !== anterior.foto || anterior.foto_publica_visivel === false))
      throw new Error('Não consegui preparar a foto para a ficha pública. Escolha outra ou desmarque “Mostrar foto na ficha pública” para mantê-la só nos documentos.');
    return { ...campos, foto_publica_leve: copia };
  }
  window.RGPetFotoPublica = { preparar };
})();
