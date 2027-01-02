import { defineRailway, project, service, volume } from "railway/iac";

export default defineRailway(() => {
  const data = volume("portal-volume", {
    region: "iad",
    sizeMB: 500,
  });

  const portal = service("portal", {
    build: {
      builder: "DOCKERFILE",
      dockerfilePath: "Dockerfile.railway",
    },
    healthcheck: "/healthz",
    healthcheckTimeout: 30,
    env: {
      DB_JOURNAL_MODE: "DELETE",
    },
    volumeMounts: {
      "/data": data,
    },
  });

  return project("heimakte-probe", {
    variables: { managed: false },
    resources: [portal, data],
  });
});
