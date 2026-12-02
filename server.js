const express = require('express');
const mysql = require('mysql2/promise');

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ---------- Conexión a MySQL (variables de Railway) ----------
const pool = mysql.createPool({
  host: process.env.MYSQLHOST || 'localhost',
  port: process.env.MYSQLPORT || 3306,
  user: process.env.MYSQLUSER || 'root',
  password: process.env.MYSQLPASSWORD || '',
  database: process.env.MYSQLDATABASE || 'railway',
  waitForConnections: true,
  connectionLimit: 10,
});

async function iniciarBD() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS contactos (
      id INT AUTO_INCREMENT PRIMARY KEY,
      nombres VARCHAR(150) NOT NULL,
      direccion VARCHAR(200) DEFAULT NULL,
      correo VARCHAR(150) NOT NULL,
      comentarios TEXT NOT NULL,
      creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
}

// ---------- Protección del panel (usuario: admin) ----------
function soloAdmin(req, res, next) {
  const clave = process.env.ADMIN_PASSWORD || 'admin123';
  const auth = (req.headers.authorization || '').split(' ')[1] || '';
  const [user, pass] = Buffer.from(auth, 'base64').toString().split(':');
  if (user === 'admin' && pass === clave) return next();
  res.set('WWW-Authenticate', 'Basic realm="Admin"');
  res.status(401).send('Acceso restringido');
}

// ---------- Formulario de contactos.html (action="envio.php") ----------
app.post('/envio.php', async (req, res) => {
  try {
    const { nombres, direction, correo, comentarios } = req.body;
    if (!nombres || !correo || !comentarios) return res.redirect('/contactos.html?error=1');
    await pool.query(
      'INSERT INTO contactos (nombres,direccion,correo,comentarios) VALUES (?,?,?,?)',
      [nombres.trim(), (direction || '').trim(), correo.trim(), comentarios.trim()]
    );
    res.redirect('/contactos.html?enviado=1');
  } catch (e) {
    console.error(e);
    res.redirect('/contactos.html?error=1');
  }
});

// ---------- API CRUD (solo admin) ----------
app.get('/api/contactos', soloAdmin, async (req, res) => {
  const q = `%${req.query.q || ''}%`;
  const [filas] = await pool.query(
    'SELECT * FROM contactos WHERE nombres LIKE ? OR correo LIKE ? ORDER BY id DESC', [q, q]);
  res.json(filas);
});

app.post('/api/contactos', soloAdmin, async (req, res) => {
  const { nombres, direccion, correo, comentarios } = req.body;
  if (!nombres || !correo || !comentarios) return res.status(400).json({ error: 'Faltan datos' });
  const [r] = await pool.query(
    'INSERT INTO contactos (nombres,direccion,correo,comentarios) VALUES (?,?,?,?)',
    [nombres, direccion || '', correo, comentarios]);
  res.status(201).json({ id: r.insertId });
});

app.put('/api/contactos/:id', soloAdmin, async (req, res) => {
  const { nombres, direccion, correo, comentarios } = req.body;
  await pool.query(
    'UPDATE contactos SET nombres=?, direccion=?, correo=?, comentarios=? WHERE id=?',
    [nombres, direccion || '', correo, comentarios, req.params.id]);
  res.json({ ok: true });
});

app.delete('/api/contactos/:id', soloAdmin, async (req, res) => {
  await pool.query('DELETE FROM contactos WHERE id=?', [req.params.id]);
  res.json({ ok: true });
});

// ---------- Panel y archivos del sitio ----------
app.get('/admin', soloAdmin, (req, res) => res.sendFile(__dirname + '/admin.html'));

const privados = ['/server.js', '/package.json', '/package-lock.json', '/admin.html'];
app.use((req, res, next) => (privados.includes(req.path) ? res.status(404).end() : next()));
// extensions: permite abrir /contactos en lugar de /contactos.html
app.use(express.static(__dirname, { dotfiles: 'deny', extensions: ['html'] }));

// ---------- Arranque ----------
const PORT = process.env.PORT || 3000;
iniciarBD()
  .then(() => app.listen(PORT, () => console.log('Servidor en puerto ' + PORT)))
  .catch(err => { console.error('Error con la base de datos:', err.message); process.exit(1); });