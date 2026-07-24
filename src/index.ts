import "dotenv/config";

import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";

async function main(): Promise<void> {
  if (!process.env.GROQ_API_KEY) {
    throw new Error(
      "GROQ_API_KEY is missing from your .env file",
    );
  }

  /*
   * Import after dotenv is loaded.
   * agent.ts reads GROQ_API_KEY while the module initializes.
   */
  const { runSupportAgent } = await import("./agent.js");

  const terminal = createInterface({
    input: stdin,
    output: stdout,
  });

  console.log("\nAgentWatch demo support agent");
  console.log(
    `Model: ${
      process.env.GROQ_MODEL ??
      "openai/gpt-oss-120b"
    }`,
  );
  console.log("Type 'exit' to stop.\n");

  console.log("Available test data:");
  console.log("• Orders: ORD-1001, ORD-1002, ORD-1003");
  console.log(
    "• Customers: rahul@example.com, priya@example.com",
  );

  console.log("\nExample prompts:");
  console.log("• Where is order ORD-1001?");
  console.log(
    "• Check the subscription for priya@example.com",
  );
  console.log(
    "• Create a high-priority ticket for rahul@example.com because the package arrived damaged",
  );
  console.log(
    "• Where is order ORD-9999?",
  );
  console.log("");

  try {
    while (true) {
      const userInput = await terminal.question("You: ");
      const normalizedInput = userInput.trim();

      if (
        normalizedInput.toLowerCase() === "exit" ||
        normalizedInput.toLowerCase() === "quit"
      ) {
        console.log("\nAgent stopped.");
        break;
      }

      if (!normalizedInput) {
        continue;
      }

      console.log("\nAgent is working...");

      const execution =
        await runSupportAgent(normalizedInput);

      if (execution.status === "success") {
        console.log(`\nAgent: ${execution.output}`);
      } else {
        console.error(
          `\nAgent failed: ${execution.error}`,
        );
      }

      console.log("\nExecution details:");
      console.log(
        JSON.stringify(
          {
            status: execution.status,
            latencyMs: execution.latencyMs,
            model: execution.model,
            iterations: execution.iterations,
            toolsUsed: execution.toolsUsed,
            toolCalls: execution.toolCalls,
            promptTokens: execution.promptTokens,
            completionTokens:
              execution.completionTokens,
            totalTokens: execution.totalTokens,
          },
          null,
          2,
        ),
      );

      console.log("");
    }
  } finally {
    terminal.close();
  }
}

main().catch((error) => {
  console.error(
    "\nFatal error:",
    error instanceof Error
      ? error.message
      : error,
  );

  process.exit(1);
});