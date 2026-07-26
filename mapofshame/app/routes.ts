import { type RouteConfig, index, route } from "@react-router/dev/routes";

export default [
  index("routes/home/home.tsx"),
  route("api/spillage-history/:id", "routes/spillage-history.$id.tsx"),
  route("api/spillage-history/:id/export", "routes/spillage-history.$id.export.tsx"),
] satisfies RouteConfig;
