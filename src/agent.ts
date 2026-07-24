import Groq from "groq-sdk";

import {
  createSupportTicket,
  getOrderStatus,
  getSubscriptionStatus,
  type ToolResult,
} from "./tools.js";
import {watch} from "@agentwatch-beta/sdk"

const groqApiKey = process.env.GROQ_API_KEY;

if (!groqApiKey) {
  throw new Error("GROQ_API_KEY is missing from the environment");
}

const client = new Groq({
  apiKey: groqApiKey,
});

const model =
  process.env.GROQ_MODEL ?? "openai/gpt-oss-120b";

const SYSTEM_PROMPT = `
You are the AgentWatch Store Support Agent.

Your ONLY responsibilities are:

1. Check order status
2. Check subscription status
3. Create support tickets

You are NOT a general AI assistant.

Rules:

- Never answer questions outside these three responsibilities.
- Never answer programming, mathematics, history, politics, weather, science, or general knowledge questions.
- Never guess.
- Never invent information.
- Never fabricate orders, subscriptions, tracking numbers, or ticket IDs.
- Always use the available tools when information is required.
- If required information is missing (such as order ID or customer email), ask ONLY for that information.
- If the request is unrelated to store support, politely refuse.

When refusing, respond exactly:

"I'm the Store Support Agent. I can only help with:
• Order status
• Subscription status
• Support tickets"

Do not add anything else.
`;

const tools: Groq.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_order_status",
      description:
        "Look up an order using its order ID and return its current status, item, total, and tracking number when available.",
      parameters: {
        type: "object",
        properties: {
          orderId: {
            type: "string",
            description:
              "The order ID, for example ORD-1001",
          },
        },
        required: ["orderId"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "get_subscription_status",
      description:
        "Look up a customer's subscription plan, billing status, and renewal date using their email address.",
      parameters: {
        type: "object",
        properties: {
          customerEmail: {
            type: "string",
            description: "The customer's email address",
          },
        },
        required: ["customerEmail"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_support_ticket",
      description:
        "Create a support ticket after the user explicitly requests support escalation.",
      parameters: {
        type: "object",
        properties: {
          customerEmail: {
            type: "string",
            description: "The customer's email address",
          },
          subject: {
            type: "string",
            description: "A short title describing the issue",
          },
          description: {
            type: "string",
            description:
              "A clear description of the customer's problem",
          },
          priority: {
            type: "string",
            enum: ["low", "medium", "high"],
            description:
              "The urgency level of the support ticket",
          },
        },
        required: [
          "customerEmail",
          "subject",
          "description",
          "priority",
        ],
        additionalProperties: false,
      },
    },
  },
];

type ToolCallRecord = {
  name: string;
  arguments: Record<string, unknown>;
  result: ToolResult;
  durationMs: number;
};

export type AgentExecution = {
  input: string;
  output: string;
  status: "success" | "error";
  latencyMs: number;
  model: string;
  toolsUsed: string[];
  toolCalls: ToolCallRecord[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  iterations: number;
  error?: string;
};

function parseToolArguments(
  rawArguments: string,
): Record<string, unknown> {
  try {
    const parsed = JSON.parse(rawArguments);

    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      throw new Error("Tool arguments must be an object");
    }

    return parsed as Record<string, unknown>;
  } catch (error) {
    throw new Error(
      `Invalid tool arguments: ${
        error instanceof Error
          ? error.message
          : "unknown parsing error"
      }`,
    );
  }
}

function requireString(
  args: Record<string, unknown>,
  field: string,
): string {
  const value = args[field];

  if (typeof value !== "string" || !value.trim()) {
    throw new Error(
      `Tool argument "${field}" must be a non-empty string`,
    );
  }

  return value.trim();
}

function executeTool(
  toolName: string,
  rawArguments: string,
): {
  arguments: Record<string, unknown>;
  result: ToolResult;
} {
  const args = parseToolArguments(rawArguments);

  switch (toolName) {
    case "get_order_status": {
      const orderId = requireString(args, "orderId");

      return {
        arguments: args,
        result: getOrderStatus(orderId),
      };
    }

    case "get_subscription_status": {
      const customerEmail = requireString(
        args,
        "customerEmail",
      );

      return {
        arguments: args,
        result: getSubscriptionStatus(customerEmail),
      };
    }

    case "create_support_ticket": {
      const customerEmail = requireString(
        args,
        "customerEmail",
      );
      const subject = requireString(args, "subject");
      const description = requireString(
        args,
        "description",
      );
      const priority = requireString(args, "priority");

      if (
        priority !== "low" &&
        priority !== "medium" &&
        priority !== "high"
      ) {
        throw new Error(
          'Tool argument "priority" must be low, medium, or high',
        );
      }

      return {
        arguments: args,
        result: createSupportTicket({
          customerEmail,
          subject,
          description,
          priority,
        }),
      };
    }

    default:
      return {
        arguments: args,
        result: {
          success: false,
          error: `Unknown tool: ${toolName}`,
        },
      };
  }
}

export async function executeSupportAgent (
  userInput: string,
): Promise<AgentExecution> {
  const startedAt = Date.now();

  const toolsUsed: string[] = [];
  const toolCalls: ToolCallRecord[] = [];

  let promptTokens = 0;
  let completionTokens = 0;
  let totalTokens = 0;
  let iterations = 0;

  const cleanInput = userInput.trim();

  if (!cleanInput) {
    return {
      input: userInput,
      output: "",
      status: "error",
      latencyMs: 0,
      model,
      toolsUsed,
      toolCalls,
      promptTokens,
      completionTokens,
      totalTokens,
      iterations,
      error: "User input cannot be empty",
    };
  }

  const messages: Groq.Chat.Completions.ChatCompletionMessageParam[] =
    [
      {
        role: "system",
        content: SYSTEM_PROMPT,
      },
      {
        role: "user",
        content: cleanInput,
      },
    ];

  try {
    const maxIterations = 5;

    for (
      let iteration = 1;
      iteration <= maxIterations;
      iteration += 1
    ) {
      iterations = iteration;

      const completion =
        await client.chat.completions.create({
          model,
          messages,
          tools,
          tool_choice: "auto",
          temperature: 0.2,
          max_completion_tokens: 700,
        });

      promptTokens += completion.usage?.prompt_tokens ?? 0;
      completionTokens +=
        completion.usage?.completion_tokens ?? 0;
      totalTokens += completion.usage?.total_tokens ?? 0;

      const assistantMessage =
        completion.choices[0]?.message;

      if (!assistantMessage) {
        throw new Error(
          "Groq returned no assistant message",
        );
      }

      messages.push(assistantMessage);

      const requestedToolCalls =
        assistantMessage.tool_calls ?? [];

      if (requestedToolCalls.length === 0) {
        const output =
          typeof assistantMessage.content === "string"
            ? assistantMessage.content.trim()
            : "";

        if (!output) {
          throw new Error(
            "Groq returned neither a final answer nor a tool call",
          );
        }

        return {
          input: cleanInput,
          output,
          status: "success",
          latencyMs: Date.now() - startedAt,
          model,
          toolsUsed,
          toolCalls,
          promptTokens,
          completionTokens,
          totalTokens,
          iterations,
        };
      }

      for (const toolCall of requestedToolCalls) {
        if (toolCall.type !== "function") {
          continue;
        }

        const toolStartedAt = Date.now();
        const toolName = toolCall.function.name;

        let args: Record<string, unknown> = {};
        let result: ToolResult;

        try {
          const execution = executeTool(
            toolName,
            toolCall.function.arguments,
          );

          args = execution.arguments;
          result = execution.result;
        } catch (error) {
          result = {
            success: false,
            error:
              error instanceof Error
                ? error.message
                : "Unknown tool execution error",
          };
        }

        const durationMs =
          Date.now() - toolStartedAt;

        toolsUsed.push(toolName);

        toolCalls.push({
          name: toolName,
          arguments: args,
          result,
          durationMs,
        });

        messages.push({
          role: "tool",
          tool_call_id: toolCall.id,
          content: JSON.stringify(result),
        });
      }
    }

    throw new Error(
      "Agent reached the maximum number of tool-call iterations",
    );
  } catch (error) {
    return {
      input: cleanInput,
      output: "",
      status: "error",
      latencyMs: Date.now() - startedAt,
      model,
      toolsUsed,
      toolCalls,
      promptTokens,
      completionTokens,
      totalTokens,
      iterations,
      error:
        error instanceof Error
          ? error.message
          : "Unknown agent execution error",
    };
  }

}
// 
const agentWatchApiKey = process.env.AGENTWATCH_API_KEY;
const agentWatchAgentId = process.env.AGENTWATCH_AGENT_ID;

if (!agentWatchApiKey) {
  throw new Error(
    "AGENTWATCH_API_KEY is missing from the environment",
  );
}

if (!agentWatchAgentId) {
  throw new Error(
    "AGENTWATCH_AGENT_ID is missing from the environment",
  );
}

export const runSupportAgent = watch(
  executeSupportAgent,
  {
    apiKey: agentWatchApiKey,
    agentId: agentWatchAgentId,
  },
);

// runSupportAgent();