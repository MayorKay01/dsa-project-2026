import { createServer } from "node:http";
import { createApp } from "./http/app.js";
import { config } from "./config.js";

const app = createApp();

const server = createServer(app);

server.listen(config.port, () => {
  console.log(`Server running at http://localhost:${config.port}`);
});
