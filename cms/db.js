const { Pool, types } = require('pg');
require('dotenv').config();

// BIGINT (COUNT(*), colunas bigint) chega do pg como string por defeito.
// O resto do código espera números (como acontecia com o mysql2).
types.setTypeParser(20, v => parseInt(v, 10));

const host = process.env.DB_HOST;
const isLocal = !host || host === 'localhost' || host === '127.0.0.1';
const useSsl = process.env.DB_SSL
  ? process.env.DB_SSL !== 'false'
  : !isLocal;

const pool = new Pool({
  host,
  port:     Number(process.env.DB_PORT) || 5432,
  user:     process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  ssl:      useSsl ? { rejectUnauthorized: false } : false,
  max: 10,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
});

// Evita que um erro numa ligação inativa derrube o processo.
pool.on('error', err => console.error('Erro no pool PostgreSQL:', err.message));

// ─── Camada de compatibilidade MySQL → PostgreSQL ───────────────────────────
// Mantém a API `const [rows] = await db.query(sql, params)` usada em todo o
// projeto e traduz o SQL no momento da execução:
//   ?                      → $1, $2, ...        (arrays expandem como no mysql2)
//   `ident`                → "ident"
//   ID, createdAt, ...     → "ID", "createdAt"  (colunas com maiúsculas)
//   LIKE                   → ILIKE              (MySQL é case-insensitive)
//   <=>                    → IS NOT DISTINCT FROM
//   INSERT IGNORE          → INSERT ... ON CONFLICT DO NOTHING
//   INSERT                 → acrescenta RETURNING para preencher insertId

const CASE_SENSITIVE_IDENTS = new Set([
  'ID', 'altText', 'userProfile', 'OauthId', 'authProvider',
  'otpGeneratedTime', 'createdAt', 'updatedAt',
]);

// Chave primária de cada tabela (para devolver insertId). Tabelas ausentes
// (post_terms, role_permissions, ...) não têm id gerado.
const PK = {
  categories: 'id', fields: 'id', field_groups: 'id', media: 'id',
  menus: 'id', menu_itens: 'id', password_resets: 'id', post_types: 'id',
  registers: 'id', roles: 'id', terms: 'id', post_meta: 'id',
  wp_posts: '"ID"',
};

function translate(sql, params = []) {
  const out = [];
  const values = [];
  let i = 0;
  let next = 0; // próximo parâmetro `?` a consumir
  const n = sql.length;

  while (i < n) {
    const ch = sql[i];

    // 'string literal' (copiado tal e qual)
    if (ch === "'") {
      let j = i + 1;
      while (j < n) {
        if (sql[j] === "'" && sql[j + 1] === "'") j += 2;
        else if (sql[j] === "'") { j++; break; }
        else j++;
      }
      out.push(sql.slice(i, j));
      i = j;
      continue;
    }

    // "identificador" já em formato Postgres
    if (ch === '"') {
      const j = sql.indexOf('"', i + 1);
      const end = j === -1 ? n : j + 1;
      out.push(sql.slice(i, end));
      i = end;
      continue;
    }

    // `identificador` MySQL
    if (ch === '`') {
      const j = sql.indexOf('`', i + 1);
      const end = j === -1 ? n : j;
      out.push('"' + sql.slice(i + 1, end) + '"');
      i = end + 1;
      continue;
    }

    // placeholder
    if (ch === '?') {
      out.push(expandPlaceholder(params[next++], values));
      i++;
      continue;
    }

    // operador null-safe
    if (ch === '<' && sql.startsWith('<=>', i)) {
      out.push(' IS NOT DISTINCT FROM ');
      i += 3;
      continue;
    }

    // palavra
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(sql[j])) j++;
      const word = sql.slice(i, j);
      if (CASE_SENSITIVE_IDENTS.has(word)) out.push('"' + word + '"');
      else if (word.toUpperCase() === 'LIKE') out.push('ILIKE');
      else if (word.toUpperCase() === 'IFNULL') out.push('COALESCE');
      else out.push(word);
      i = j;
      continue;
    }

    out.push(ch);
    i++;
  }

  return { text: out.join(''), values };
}

function pgValue(v) {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (v === undefined) return null;
  return v;
}

// Expande um valor para placeholders. Arrays comportam-se como no mysql2:
//   [a, b]          → $1, $2
//   [[a, b], [c,d]] → ($1, $2), ($3, $4)
function expandPlaceholder(v, values) {
  if (Array.isArray(v)) {
    if (v.length && Array.isArray(v[0])) {
      return v.map(row => '(' + row.map(x => { values.push(pgValue(x)); return '$' + values.length; }).join(', ') + ')').join(', ');
    }
    return v.map(x => { values.push(pgValue(x)); return '$' + values.length; }).join(', ');
  }
  values.push(pgValue(v));
  return '$' + values.length;
}

function prepare(sql, params) {
  let { text, values } = translate(sql, params);
  const trimmed = text.trim();

  if (/^INSERT\s+IGNORE\b/i.test(trimmed)) {
    text = trimmed.replace(/^INSERT\s+IGNORE/i, 'INSERT').replace(/;?\s*$/, '') + ' ON CONFLICT DO NOTHING';
  }

  const m = /^INSERT\s+INTO\s+"?(\w+)"?/i.exec(text.trim());
  if (m && !/\bRETURNING\b/i.test(text) && PK[m[1]]) {
    text = text.trim().replace(/;?\s*$/, '') + ' RETURNING ' + PK[m[1]];
  }
  return { text, values };
}

function shape(res) {
  if (res.command === 'SELECT') return [res.rows, res.fields];
  const first = res.rows && res.rows[0];
  return [{
    insertId: first ? Object.values(first)[0] : 0,
    affectedRows: res.rowCount,
    rowCount: res.rowCount,
  }];
}

function query(sql, params = []) {
  const { text, values } = prepare(sql, params);
  return pool.query(text, values).then(shape);
}

// Teste de ligação no arranque
pool.query('SELECT 1')
  .then(() => console.log('✅ PostgreSQL ligado com sucesso'))
  .catch(err => console.error('❌ Erro a ligar ao PostgreSQL:', err.message));

module.exports = { query, pool, translate: prepare };
