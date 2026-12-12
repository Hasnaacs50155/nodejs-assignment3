/* =====================================================================
   ASSIGNMENT 3 — Node.js
  


/* =====================================================================
   PART 1 — NODE INTERNALS (ANSWERS)
   ===================================================================== */

/*
   1) What is the Node.js Event Loop?

   The event loop is the mechanism that lets Node.js run non-blocking I/O
   on a single thread. It is a loop made of phases (timers -> pending
   callbacks -> poll -> check -> close callbacks), and each phase has its
   own FIFO queue of callbacks. The loop takes callbacks from those queues
   and runs them on the main thread one at a time, and it only does so when
   the call stack is empty. If there is nothing to run, it waits in the poll
   phase for I/O to complete.


   2) What is Libuv and what role does it play in Node.js?

   Libuv is the C library that gives Node.js its asynchronous I/O. It
   provides the event loop itself, the thread pool that runs work the
   operating system cannot do asynchronously (file system, DNS lookup,
   crypto, zlib), and one cross-platform API for files, sockets, DNS,
   timers and child processes. Node's JavaScript calls down to libuv, and
   libuv notifies Node when a job finishes so its callback can be queued.


   3) How does Node.js handle asynchronous operations under the hood?

   When you call an async API such as fs.readFile, the call is handed to
   libuv and returns immediately, so the main thread keeps executing
   JavaScript. If the OS can perform the operation asynchronously (network
   sockets via epoll / kqueue / IOCP), the kernel does it and libuv is
   notified when it is ready. If it cannot (file system, DNS, crypto),
   libuv puts the job on its thread pool. When the operation completes, its
   callback is placed in the right queue and the event loop runs it as soon
   as the call stack is empty.


   4) What is the difference between the Call Stack, Event Queue and
      Event Loop?

   The call stack is LIFO and is where synchronous JavaScript actually
   executes, one frame at a time, on the single main thread. The event
   queue (there are several, plus the microtask queue used by promise
   .then, which is drained first) holds callbacks waiting for their turn.
   The event loop is the coordinator: it checks the stack, moves the next
   callback from a queue onto the stack, and repeats; when the stack and
   the queues are empty it waits for new events.


   5) What is the Node.js thread pool and how do you set the thread pool
      size?

   The thread pool is a group of worker threads inside libuv that run
   operations which would otherwise block the main thread: file system
   calls, dns.lookup, crypto (pbkdf2, randomBytes) and zlib compression.
   Its default size is 4. You set it with the UV_THREADPOOL_SIZE
   environment variable before the process starts, for example
   UV_THREADPOOL_SIZE=8 node server.js (maximum 1024). It is read at
   startup only, so changing process.env while the app is running has no
   effect.


   6) How does Node.js handle blocking and non-blocking code execution?

   Blocking code keeps the main thread busy until it finishes, for example
   the synchronous fs methods (readFileSync), a long CPU loop, or a heavy
   JSON.parse. Because JavaScript runs on one thread, blocking code stops
   the event loop and every other request waits. Non-blocking code returns
   immediately, the work is done by the kernel or by the thread pool, and a
   callback runs later. So we use the asynchronous versions of the APIs,
   keep callbacks short, and move heavy CPU work to worker_threads or a
   child process.
*/


/* =====================================================================
   PART 2 — USERS API
   Express + fs on users.json. There is no in-memory array: every request
   reads the file and writes it back.
   ===================================================================== */

const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = 3000;
const usersFile = path.join(__dirname, "users.json");

app.use(express.json());

// ---------- helpers ----------

// Create users.json on the first run so nothing has to be written by hand.
function ensureUsersFile() {
  if (!fs.existsSync(usersFile)) {
    fs.writeFileSync(usersFile, "[]");
  }
}

function readUsers() {
  ensureUsersFile();
  const data = fs.readFileSync(usersFile, "utf8");
  return data.trim() === "" ? [] : JSON.parse(data);
}

function writeUsers(users) {
  fs.writeFileSync(usersFile, JSON.stringify(users, null, 2));
}

// ---------- 1. POST /user : add a new user ----------
app.post("/user", (req, res) => {
  const { name, age, email } = req.body || {};

  if (!name || age === undefined || !email) {
    return res.status(400).json({ message: "Name, age and email are required." });
  }

  const users = readUsers();

  const emailExists = users.some(
    (user) => String(user.email).toLowerCase() === String(email).toLowerCase()
  );
  if (emailExists) {
    return res.status(409).json({ message: "Email already exists." });
  }

  const newUser = {
    id: users.length > 0 ? Math.max(...users.map((user) => user.id)) + 1 : 1,
    name: name,
    age: Number(age),
    email: email,
  };

  users.push(newUser);
  writeUsers(users);

  res.status(201).json({ message: "User added successfully." });
});

// ---------- 2. GET /user : get all users ----------
app.get("/user", (req, res) => {
  const users = readUsers();
  res.json(users);
});

// ---------- 3. GET /user/getByName : get a user by name ----------
app.get("/user/getByName", (req, res) => {
  const { name } = req.query;

  if (!name) {
    return res.status(400).json({ message: "Name query parameter is required." });
  }

  const users = readUsers();
  const user = users.find(
    (u) => String(u.name).toLowerCase() === String(name).toLowerCase()
  );

  if (!user) {
    return res.status(404).json({ message: "User name not found." });
  }

  res.json(user);
});

// ---------- 4. GET /user/filter : filter users by minimum age ----------
app.get("/user/filter", (req, res) => {
  const { minAge } = req.query;

  if (minAge === undefined) {
    return res.status(400).json({ message: "minAge query parameter is required." });
  }

  const users = readUsers();
  const filtered = users.filter((user) => Number(user.age) >= Number(minAge));

  if (filtered.length === 0) {
    return res.status(404).json({ message: "no user found" });
  }

  res.json(filtered);
});

// ---------- 5. PATCH /user/:id : update name, age or email ----------
app.patch("/user/:id", (req, res) => {
  const id = Number(req.params.id);
  const { name, age, email } = req.body || {};

  const users = readUsers();
  const index = users.findIndex((user) => user.id === id);

  if (index === -1) {
    return res.status(404).json({ message: "User ID not found." });
  }

  const updatedFields = [];

  if (name !== undefined) {
    users[index].name = name;
    updatedFields.push("name");
  }

  if (age !== undefined) {
    users[index].age = Number(age);
    updatedFields.push("age");
  }

  if (email !== undefined) {
    const emailTaken = users.some(
      (user) =>
        user.id !== id &&
        String(user.email).toLowerCase() === String(email).toLowerCase()
    );
    if (emailTaken) {
      return res.status(409).json({ message: "Email already exists." });
    }
    users[index].email = email;
    updatedFields.push("email");
  }

  if (updatedFields.length === 0) {
    return res
      .status(400)
      .json({ message: "Nothing to update. Send name, age or email." });
  }

  writeUsers(users);

  const message =
    updatedFields.length === 1
      ? `User ${updatedFields[0]} updated successfully.`
      : "User updated successfully.";

  res.json({ message });
});

// ---------- 6. DELETE /user/:id : delete a user by ID ----------
// Registered on both paths so the id can come from the URL or from the body.
function deleteUser(req, res) {
  const body = req.body || {};
  const rawId = req.params.id !== undefined ? req.params.id : body.id;

  if (rawId === undefined || rawId === null || rawId === "") {
    return res.status(400).json({ message: "User ID is required." });
  }

  const id = Number(rawId);
  const users = readUsers();
  const index = users.findIndex((user) => user.id === id);

  if (index === -1) {
    return res.status(404).json({ message: "User ID not found." });
  }

  users.splice(index, 1);
  writeUsers(users);

  res.json({ message: "User deleted successfully." });
}

app.delete("/user", deleteUser);
app.delete("/user/:id", deleteUser);

// ---------- 7. GET /user/:id : get a user by ID ----------
// Keep this route LAST so it does not swallow /user/getByName and /user/filter.
app.get("/user/:id", (req, res) => {
  const id = Number(req.params.id);

  const users = readUsers();
  const user = users.find((u) => u.id === id);

  if (!user) {
    return res.status(404).json({ message: "User not found." });
  }

  res.json(user);
});

// Create users.json at startup too, so the file is there before the first request.
ensureUsersFile();

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});


/* =====================================================================
   BONUS — Longest Common Prefix (LeetCode 14)
   Plain code, it does not run when you start the server.
   If your instructor wants it in a separate file, copy this block
   into bonus.js and run:  node bonus.js
   ===================================================================== */

function longestCommonPrefix(strs) {
  if (strs.length === 0) return "";

  let prefix = strs[0];

  for (let i = 1; i < strs.length; i++) {
    while (strs[i].indexOf(prefix) !== 0) {
      prefix = prefix.slice(0, -1);
      if (prefix === "") return "";
    }
  }

  return prefix;
}

// quick check (uncomment to print the three results):
// console.log(longestCommonPrefix(["flower", "flow", "flight"]));      // "fl"
// console.log(longestCommonPrefix(["dog", "racecar", "car"]));         // ""
// console.log(longestCommonPrefix(["interview", "internet", "internal"])); // "inter"