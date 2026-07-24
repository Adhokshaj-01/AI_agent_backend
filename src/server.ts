import "dotenv/config";

import cors from "@fastify/cors";
import Fastify from "fastify";
import { z } from "zod";

const envSchema = z.object({
  GROQ_API_KEY: z.string().min(1),
  GROQ_MODEL: z.string().min(1).default("openai/gpt-oss-120b"),
  PORT: z.coerce.number().int().positive().default(4000),
  HOST: z.string().default("0.0.0.0"),
  FRONTEND_URL: z
    .string()
    .url()
    .default("http://localhost:3000"),
});

const envResult = envSchema.safeParse(process.env);

if (!envResult.success) {
  console.error(
    "Invalid environment variables:",
    envResult.error.flatten().fieldErrors,
  );

  process.exit(1);
}

const env = envResult.data;

/*
 * Import after dotenv and environment validation.
 * agent.ts reads GROQ_API_KEY during module initialization.
 */
const { runSupportAgent } = await import("./agent.js");

const app = Fastify({
  logger: true,
  bodyLimit: 100_000,
});

await app.register(cors, {
  origin(origin, callback) {
    const allowedOrigins = new Set([
      env.FRONTEND_URL,
      
    ]);

    /*
     * Requests made by Postman, curl, server-to-server clients,
     * and some same-origin calls may not contain an Origin header.
     */
    if (!origin || allowedOrigins.has(origin)) {
      callback(null, true);
      return;
    }

    callback(new Error("Origin is not allowed"), false);
  },
  credentials: true,
});

const chatRequestSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, "Message is required")
    .max(2_000, "Message is too long"),
  conversationId: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional(),
});

app.get("/health", async () => {
  return {
    success: true,
    service: "agentwatch-demo-agent",
    status: "healthy",
    model: env.GROQ_MODEL,
    timestamp: new Date().toISOString(),
  };
});

app.post("/api/chat", async (request, reply) => {
  const parsedBody = chatRequestSchema.safeParse(request.body);

  if (!parsedBody.success) {
    return reply.status(400).send({
      success: false,
      error: "INVALID_REQUEST",
      message:
        parsedBody.error.issues[0]?.message ??
        "Invalid request body",
      details: parsedBody.error.flatten().fieldErrors,
    });
  }

  const { message, conversationId } = parsedBody.data;

  const execution = await runSupportAgent(message);

  request.log.info(
    {
      conversationId,
      status: execution.status,
      latencyMs: execution.latencyMs,
      model: execution.model,
      toolsUsed: execution.toolsUsed,
      totalTokens: execution.totalTokens,
    },
    "Agent execution completed",
  );

  if (execution.status === "error") {
    return reply.status(500).send({
      success: false,
      error: "AGENT_EXECUTION_FAILED",
      message:
        execution.error ??
        "The support agent could not process the request",
      execution: {
        status: execution.status,
        latencyMs: execution.latencyMs,
        model: execution.model,
        toolsUsed: execution.toolsUsed,
        toolCalls: execution.toolCalls,
        promptTokens: execution.promptTokens,
        completionTokens: execution.completionTokens,
        totalTokens: execution.totalTokens,
        iterations: execution.iterations,
      },
    });
  }

  return reply.status(200).send({
    success: true,
    conversationId: conversationId ?? null,
    answer: execution.output,
    execution: {
      status: execution.status,
      latencyMs: execution.latencyMs,
      model: execution.model,
      toolsUsed: execution.toolsUsed,
      toolCalls: execution.toolCalls,
      promptTokens: execution.promptTokens,
      completionTokens: execution.completionTokens,
      totalTokens: execution.totalTokens,
      iterations: execution.iterations,
    },
  });
});

app.setNotFoundHandler(async (_request, reply) => {
  return reply.status(404).send({
    success: false,
    error: "NOT_FOUND",
    message: "Route not found",
  });
});

app.setErrorHandler(async (error, request, reply) => {
  request.log.error(error);

  if (reply.sent) {
    return;
  }

  return reply.status(500).send({
    success: false,
    error: "INTERNAL_SERVER_ERROR",
    message: "An unexpected server error occurred",
  });
});

async function start(): Promise<void> {
  try {
    await app.listen({
      host: env.HOST,
      port: env.PORT,
    });

    console.log(
      `\nAgent API running at http://localhost:${env.PORT}`,
    );
    console.log(
      `Health: http://localhost:${env.PORT}/health`,
    );
    console.log(
      `Chat: POST http://localhost:${env.PORT}/api/chat\n`,
    );
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, "Shutting down server");

  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

await start();