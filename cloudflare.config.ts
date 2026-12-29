export default {
  worker: {
    name: "crimson-blade-dnf",
    compatibilityDate: "2026-12-28",
    domains: ["dnf.swift.loc.cc"],
    assets: {
      notFoundHandling: "404-page",
    },
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
  },
};
