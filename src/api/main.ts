import { createApplication } from "./application.js";

async function start(): Promise<void> {
  const portValue = process.env.OP_PORT ?? "3300";
  const port = Number(portValue);
  if (
    !/^[1-9][0-9]*$/.test(portValue) ||
    !Number.isInteger(port) ||
    port > 65_535
  ) {
    throw new Error("Invalid local API port");
  }

  const app = await createApplication();
  app.enableShutdownHooks();
  try {
    await app.listen(port, "127.0.0.1");
  } catch (error) {
    await app.close();
    throw error;
  }
  console.info(`DAILIO OP API listening at http://127.0.0.1:${port}`);
}

void start().catch(() => {
  console.error("DAILIO OP API startup failed");
  process.exitCode = 1;
});
