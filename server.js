
const express = require("express");
const { Pool } = require("pg");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false }
});

const names = [
  "Даша Т.",
  "Рома",
  "Даша Р.",
  "Бодя",
  "Тимофей",
  "Ника"
];

function createAssignments() {
  let shuffled;

  do {
    shuffled = [...names];

    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
  } while (shuffled.some((n, i) => n === names[i]));

  const result = {};

  names.forEach((name, i) => {
    result[name] = shuffled[i];
  });

  return result;
}

async function getData() {
  const result = await pool.query(
    "SELECT data FROM santa_state WHERE id = 1"
  );
  return result.rows[0].data;
}

async function updateData(callback) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const result = await client.query(
      "SELECT data FROM santa_state WHERE id = 1 FOR UPDATE"
    );

    const data = result.rows[0].data;
    const response = await callback(data);

    await client.query(
      "UPDATE santa_state SET data = $1 WHERE id = 1",
      [JSON.stringify(data)]
    );

    await client.query("COMMIT");
    return response;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

// Создание таблицы базы данных
async function startServer() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS santa_state (
      id INTEGER PRIMARY KEY,
      data JSONB NOT NULL
    )
  `);

  await pool.query(`
    INSERT INTO santa_state (id, data)
    VALUES (1, '{"registered":[],"assignments":{},"drawn":[]}')
    ON CONFLICT (id) DO NOTHING
  `);

  app.listen(PORT, () => {
    console.log("🎅 Тайный Санта запущен!");
    console.log("Порт: " + PORT);
  });
}

app.get("/", (req, res) => {
  res.send(`
<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Тайный Санта</title>

<style>
* { box-sizing: border-box; }

body {
  margin: 0;
  min-height: 100vh;
  display: flex;
  justify-content: center;
  align-items: center;
  background: linear-gradient(135deg, #102b22, #28513b);
  font-family: Arial, sans-serif;
  color: white;
  padding: 20px;
}

.card {
  background: #193a2d;
  padding: 35px 25px;
  border-radius: 22px;
  width: 100%;
  max-width: 420px;
  text-align: center;
  box-shadow: 0 10px 35px #0005;
}

h1 { color: #f4d58a; }
p { color: #d9e8dd; }

select, button {
  width: 100%;
  padding: 14px;
  margin-top: 15px;
  border: none;
  border-radius: 10px;
  font-size: 16px;
}

select {
  background: white;
  color: #193a2d;
}

button {
  background: #e9c36d;
  color: #263729;
  font-weight: bold;
  cursor: pointer;
}

button:disabled {
  opacity: .5;
  cursor: not-allowed;
}

#result {
  margin-top: 25px;
  color: #f4d58a;
  font-size: 23px;
  font-weight: bold;
  overflow-wrap: anywhere;
}

#status { margin-top: 20px; }
</style>
</head>

<body>
<div class="card">
  <h1>🎅 Тайный Санта 🎄</h1>
  <p>Выбери своё имя и зарегистрируйся!</p>

  <select id="name">
    <option value="">Выбрать имя</option>
    ${names.map(n => `<option>${n}</option>`).join("")}
  </select>

  <button id="register" onclick="register()">Зарегистрироваться</button>

  <p id="status">Участников: 0/6</p>

  <button id="draw" onclick="draw()" disabled>
    🎁 Вытянуть имя
  </button>

  <div id="result"></div>
  <p id="message"></p>
</div>

<script>
let myName = "";

async function updateStatus() {
  const r = await fetch("/api/status");
  const d = await r.json();

  document.getElementById("status").textContent =
    "Участников: " + d.count + "/" + d.total;
}

async function register() {
  const name = document.getElementById("name").value;

  if (!name) {
    alert("Выбери имя!");
    return;
  }

  const r = await fetch("/api/register", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({name})
  });

  const d = await r.json();

  if (!r.ok) {
    alert(d.error);
    return;
  }

  myName = name;
  sessionStorage.setItem("santaName", name);

  document.getElementById("name").disabled = true;
  document.getElementById("register").disabled = true;
  document.getElementById("draw").disabled = false;

  document.getElementById("message").textContent =
    "Регистрация успешна! Можешь вытянуть имя.";

  await updateStatus();
}

async function draw() {
  if (!myName) return;

  const r = await fetch("/api/draw", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({name: myName})
  });

  const d = await r.json();

  if (!r.ok) {
    alert(d.error);
    return;
  }

  document.getElementById("result").textContent =
    "🎁 Ты даришь подарок: " + d.result;

  document.getElementById("draw").disabled = true;

  document.getElementById("message").textContent =
    "Тссс! Это секрет 🤫";
}

async function restore() {
  const saved = sessionStorage.getItem("santaName");

  if (saved) {
    const r = await fetch("/api/my-result", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({name: saved})
    });

    if (r.ok) {
      const d = await r.json();
      myName = saved;

      document.getElementById("name").value = saved;
      document.getElementById("name").disabled = true;
      document.getElementById("register").disabled = true;

      if (d.result) {
        document.getElementById("result").textContent =
          "🎁 Ты даришь подарок: " + d.result;

        document.getElementById("draw").disabled = true;

        document.getElementById("message").textContent =
          "Тссс! Это секрет 🤫";
      } else {
        document.getElementById("draw").disabled = false;
      }
    } else {
      sessionStorage.removeItem("santaName");
    }
  }

  await updateStatus();
}

restore();
</script>
</body>
</html>
  `);
});

// Статистика
app.get("/api/status", async (req, res) => {
  try {
    const data = await getData();

    res.json({
      count: data.registered.length,
      total: names.length
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({error: "Ошибка базы данных"});
  }
});

// Регистрация
app.post("/api/register", async (req, res) => {
  try {
    const name = req.body.name;

    if (!names.includes(name)) {
      return res.status(400).json({error: "Нет такого имени"});
    }

    const response = await updateData(data => {
      if (data.registered.includes(name)) {
        return {error: "Это имя уже зарегистрировано"};
      }

      if (data.registered.length >= names.length) {
        return {error: "Все участники зарегистрированы"};
      }

      if (Object.keys(data.assignments).length === 0) {
        data.assignments = createAssignments();
      }

      data.registered.push(name);
      return {success: true};
    });

    if (response.error) {
      return res.status(400).json(response);
    }

    res.json(response);
  } catch (error) {
    console.error(error);
    res.status(500).json({error: "Ошибка регистрации"});
  }
});

// Получение подарка
app.post("/api/draw", async (req, res) => {
  try {
    const name = req.body.name;

    const response = await updateData(data => {
      if (!data.registered.includes(name)) {
        return {error: "Сначала зарегистрируйся"};
      }

      const result = data.assignments[name];

      if (!result) {
        return {error: "Результат не найден"};
      }

      if (!data.drawn.includes(name)) {
        data.drawn.push(name);
      }

      return {result};
    });

    if (response.error) {
      return res.status(400).json(response);
    }

    res.json(response);
  } catch (error) {
    console.error(error);
    res.status(500).json({error: "Ошибка жеребьёвки"});
  }
});

// Восстановление результата
app.post("/api/my-result", async (req, res) => {
  try {
    const name = req.body.name;
    const data = await getData();

    if (!data.registered.includes(name)) {
      return res.status(400).json({error: "Не зарегистрирован"});
    }

    res.json({
      result: data.drawn.includes(name)
        ? data.assignments[name]
        : null
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({error: "Ошибка базы данных"});
  }
});

startServer().catch(error => {
  console.error("Ошибка запуска сервера:", error);
  process.exit(1);
});

