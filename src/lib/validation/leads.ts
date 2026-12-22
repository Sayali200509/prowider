import { z } from "zod";
import { SERVICE_SEED } from "@/lib/config";

export const createLeadSchema = z.object({
  customerName: z.string().trim().min(1, "Customer name is required").max(100),
  mobile: z.string().trim().min(1, "Mobile number is required").max(20),
  city: z.string().trim().min(1, "City is required").max(100),
  serviceId: z.coerce
    .number()
    .int("Service type is invalid")
    .refine(
      (value) => SERVICE_SEED.some((service) => service.id === value),
      "Service type is invalid",
    ),
  description: z
    .string()
    .trim()
    .max(1000, "Description is too long")
    .optional(),
});

export type CreateLeadInput = z.infer<typeof createLeadSchema>;
