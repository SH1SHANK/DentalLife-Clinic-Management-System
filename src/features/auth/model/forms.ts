import { z } from "zod"

const emailSchema = z
    .string()
    .trim()
    .min(1, "Enter your email address.")
    .email("Enter a valid email address.")

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password."),
})

export const forgotPasswordSchema = z.object({
  email: emailSchema,
})

export const updatePasswordSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })

export const requestAccessSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Full name must be 120 characters or fewer."),
    email: emailSchema.max(254, "Email must be 254 characters or fewer."),
    designation: z
      .string()
      .trim()
      .max(100, "Designation must be 100 characters or fewer.")
      .optional(),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })

export type SignInValues = z.infer<typeof signInSchema>
export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>
export type UpdatePasswordValues = z.infer<typeof updatePasswordSchema>
export type RequestAccessValues = z.infer<typeof requestAccessSchema>

export const setupSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(120, "Full name must be 120 characters or fewer."),
    phone: z.string().trim().max(30, "Phone number is too long.").optional(),
    designation: z
      .string()
      .trim()
      .max(100, "Designation must be 100 characters or fewer.")
      .optional(),
    password: z.string().min(8, "Password must be at least 8 characters."),
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match.",
    path: ["confirmPassword"],
  })

export type SetupValues = z.infer<typeof setupSchema>
