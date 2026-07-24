export type Order = {
  id: string;
  customerEmail: string;
  status: "processing" | "shipped" | "delivered" | "cancelled";
  item: string;
  total: number;
  trackingNumber?: string;
};

export type Subscription = {
  customerEmail: string;
  plan: "free" | "pro" | "business";
  status: "active" | "past_due" | "cancelled";
  renewsAt: string | null;
};

export type Ticket = {
  id: string;
  customerEmail: string;
  subject: string;
  description: string;
  priority: "low" | "medium" | "high";
  createdAt: string;
};

export const orders: Order[] = [
  {
    id: "ORD-1001",
    customerEmail: "rahul@example.com",
    status: "shipped",
    item: "Wireless Headphones",
    total: 4999,
    trackingNumber: "AW-TRACK-88991",
  },
  {
    id: "ORD-1002",
    customerEmail: "priya@example.com",
    status: "processing",
    item: "Mechanical Keyboard",
    total: 7499,
  },
  {
    id: "ORD-1003",
    customerEmail: "aditya@example.com",
    status: "delivered",
    item: "USB-C Dock",
    total: 3299,
    trackingNumber: "AW-TRACK-77120",
  },
];

export const subscriptions: Subscription[] = [
  {
    customerEmail: "rahul@example.com",
    plan: "pro",
    status: "active",
    renewsAt: "2026-08-15",
  },
  {
    customerEmail: "priya@example.com",
    plan: "business",
    status: "past_due",
    renewsAt: null,
  },
];

export const tickets: Ticket[] = [];