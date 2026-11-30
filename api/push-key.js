module.exports = function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({error:'Método inválido'}); }
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  if (!publicKey || !/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !process.env.VAPID_PRIVATE_KEY) return res.status(503).json({error:'Notificações indisponíveis'});
  return res.status(200).json({publicKey});
};
