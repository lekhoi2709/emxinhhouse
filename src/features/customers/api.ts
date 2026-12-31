import { invokeCommand } from "@/lib/tauri";

export interface CustomerSummary {
  id: number;
  name: string;
  phone: string | null;
  social_handle: string | null;
  address: string | null;
  note: string | null;
  order_count: number;
  total_spent_vnd: number;
  last_order_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveCustomerInput {
  name: string;
  phone?: string | null;
  social_handle?: string | null;
  address?: string | null;
  note?: string | null;
}

export const listCustomers = (search = "") =>
  invokeCommand<CustomerSummary[]>("list_customers", { search });

export const createCustomer = (input: SaveCustomerInput) =>
  invokeCommand<CustomerSummary>("create_customer", { input });

export const updateCustomer = (id: number, input: SaveCustomerInput) =>
  invokeCommand<CustomerSummary>("update_customer", { id, input });

export const deleteCustomer = (id: number) =>
  invokeCommand<void>("delete_customer", { id });
