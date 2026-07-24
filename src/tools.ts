import {
  orders,
  subscriptions,
  tickets,
  type Ticket,
} from "./data.js";

export type ToolResult = {
  success: boolean;
  data?: unknown;
  error?: string;
};

export function getOrderStatus(orderId: string): ToolResult {
  const order = orders.find(
    (currentOrder) =>
      currentOrder.id.toLowerCase() === orderId.toLowerCase(),
  );

  if (!order) {
    return {
      success: false,
      error: `No order found with ID ${orderId}`,
    };
  }

  return {
    success: true,
    data: order,
  };
}

export function getSubscriptionStatus(
  customerEmail: string,
): ToolResult {
  const subscription = subscriptions.find(
    (currentSubscription) =>
      currentSubscription.customerEmail.toLowerCase() ===
      customerEmail.toLowerCase(),
  );

  if (!subscription) {
    return {
      success: false,
      error: `No subscription found for ${customerEmail}`,
    };
  }

  return {
    success: true,
    data: subscription,
  };
}

export function createSupportTicket(input: {
  customerEmail: string;
  subject: string;
  description: string;
  priority: "low" | "medium" | "high";
}): ToolResult {
  const ticket: Ticket = {
    id: `TICKET-${String(tickets.length + 1).padStart(4, "0")}`,
    customerEmail: input.customerEmail,
    subject: input.subject,
    description: input.description,
    priority: input.priority,
    createdAt: new Date().toISOString(),
  };

  tickets.push(ticket);

  return {
    success: true,
    data: ticket,
  };
}