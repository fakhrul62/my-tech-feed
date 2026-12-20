import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import App from "./App.tsx";
import Feed from "./pages/Feed.tsx";
import ItemPage from "./pages/ItemPage.tsx";
import SourcesPage from "./pages/SourcesPage.tsx";
import SocialPage from "./pages/SocialPage.tsx";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false, staleTime: 30_000 } },
});

const router = createBrowserRouter([
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Feed mode="live" key="live" /> },
      { path: "big", element: <Feed mode="big" key="big" /> },
      { path: "saved", element: <Feed mode="saved" key="saved" /> },
      { path: "c/:id", element: <Feed mode="company" key="company" /> },
      { path: "category/:id", element: <Feed mode="category" key="category" /> },
      { path: "i/*", element: <ItemPage /> },
      { path: "sources", element: <SourcesPage /> },
      { path: "social", element: <SocialPage /> },
      { path: "*", element: <div className="det"><h1>Page not found</h1><p className="lead"><a href="/">Back to the live feed</a></p></div> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
