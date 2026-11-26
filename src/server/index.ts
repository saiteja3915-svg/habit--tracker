import { createApp } from "./app.js";

const PORT = Number(process.env.PORT ?? 3000);
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

const { app } = await createApp({
  baseURL: BASE_URL,
  trustedOrigins: [
    BASE_URL,
    "http://localhost:5173",
    `http://localhost:${PORT}`,
  ],
});

app.listen(PORT, () => {
  console.log(`Quiet Steps server listening on http://localhost:${PORT}`);
});
