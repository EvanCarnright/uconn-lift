import { createApp } from "./app.js";
import { migrate } from "./migrate.js";

const port = Number(process.env.PORT ?? 4000);

const applied = await migrate();
if (applied.length) console.log(`applied migrations: ${applied.join(", ")}`);

createApp().listen(port, () => {
  console.log(`api listening on http://localhost:${port}`);
});
