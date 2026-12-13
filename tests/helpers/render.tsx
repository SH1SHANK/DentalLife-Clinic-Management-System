import type * as React from "react"
import { render, type RenderOptions } from "@testing-library/react"
import { createMemoryRouter, RouterProvider, type RouteObject } from "react-router"
import { TestProviders } from "./TestProviders.tsx"


export function renderWithMemoryRouter(
  routes: RouteObject[],
  initialEntries: string[] = ["/"],
  options?: Omit<RenderOptions, "wrapper">,
) {
  const router = createMemoryRouter(routes, { initialEntries })
  return {
    router,
    ...render(
      <RouterProvider router={router} />,
      { wrapper: TestProviders, ...options },
    ),
  }
}

export function renderWithProviders(
  ui: React.ReactElement,
  options?: Omit<RenderOptions, "wrapper">,
) {
  return render(ui, { wrapper: TestProviders, ...options })
}
