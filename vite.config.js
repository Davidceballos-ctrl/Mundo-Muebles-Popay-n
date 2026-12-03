import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

function pqrsfLocalAgentProxy(webhookUrl) {
    function configureProxy(server) {
      server.middlewares.use("/api/pqrsf-agent", (req, res) => {
        const reject = (status, error) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify({ error }));
        };
        if (req.method !== "POST") {
          res.setHeader("Allow", "POST");
          reject(405, "Método no permitido.");
          return;
        }
        if (req.headers["content-type"]?.split(";")[0].trim() !== "application/json") {
          reject(415, "Envía la solicitud en formato JSON.");
          return;
        }
        if (!webhookUrl) {
          reject(503, "Configura PQRSF_CHATBOT_WEBHOOK_URL en .env.local.");
          return;
        }

        const chunks = [];
        let bytes = 0;
        req.on("data", chunk => {
          if (res.writableEnded) return;
          bytes += chunk.length;
          if (bytes > 1_000_000) {
            reject(413, "El lote supera el tamaño permitido.");
            return;
          }
          chunks.push(chunk);
        });
        req.on("end", async () => {
          if (res.writableEnded) return;
          try {
            const upstream = await fetch(webhookUrl, {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: Buffer.concat(chunks).toString("utf8"),
              signal: AbortSignal.timeout(60_000),
            });
            const body = await upstream.text();
            res.statusCode = upstream.status;
            res.setHeader("Content-Type", "text/plain; charset=utf-8");
            res.setHeader("X-Content-Type-Options", "nosniff");
            res.end(body);
          } catch {
            reject(502, "No se pudo conectar con el chatbot PQRSF.");
          }
        });
        req.on("error", () => {
          if (!res.headersSent) reject(400, "No se pudo leer la solicitud PQRSF.");
        });
      });
    }
  return {
    name: "pqrsf-local-agent-proxy",
    configureServer: configureProxy,
    configurePreviewServer: configureProxy,
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "PQRSF_");
  const webhookUrl = env.PQRSF_CHATBOT_WEBHOOK_URL || "";
  return {
  plugins: [react(), pqrsfLocalAgentProxy(webhookUrl)],

  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Recharts — heavy charting library
          if (id.includes("node_modules/recharts") ||
              id.includes("node_modules/d3")       ||
              id.includes("node_modules/victory")) {
            return "vendor-charts";
          }
          // PDF
          if (id.includes("node_modules/jspdf") ||
              id.includes("node_modules/html2canvas")) {
            return "vendor-pdf";
          }
          // Excel (write-excel-file — liviano, ~126KB)
          if (id.includes("node_modules/write-excel-file")) {
            return "vendor-excel";
          }
          // React core — siempre en caché después del primer visit
          if (id.includes("node_modules/react")             ||
              id.includes("node_modules/react-dom")         ||
              id.includes("node_modules/react-router-dom")  ||
              id.includes("node_modules/scheduler")) {
            return "vendor-react";
          }
          // Todo lo demás de node_modules va junto
          if (id.includes("node_modules")) {
            return "vendor-misc";
          }
          // Tu código de app va en index
        },
      },
    },
    chunkSizeWarningLimit: 500,
    minify:    "esbuild",
    sourcemap: false,
    // Eliminar console.log en producción
    esbuild: { drop: ["console", "debugger"] },
  },

  test: {
    globals:    true,
    environment:"jsdom",
    setupFiles: "./tests/setup.js",
  },

  optimizeDeps: {
    include: ["react", "react-dom", "react-router-dom", "recharts", "dayjs"],
  },
  };
});
