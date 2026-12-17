import { expect, test } from "bun:test";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import schema from "../schemas/registry.schema.json";
import { backportNetwork } from "./backport_subgraphs";
import type { Network } from "./types/registry";

const ajv = new Ajv({ strict: true });
addFormats(ajv);
ajv.addSchema(schema, "registry");
const valid = ajv.getSchema("registry#/$defs/SubgraphsService")!;
const dips = {
  kind: "dips",
  provider: "the-graph-foundation",
  protocolNetworks: ["eip155:421614"],
};

test("only DIPS entries can specify protocol chains", () => {
  expect(valid(dips)).toBe(true);
  expect(
    valid({ ...dips, protocolNetworks: ["eip155:421614", "eip155:42161"] }),
  ).toBe(true);
  for (const protocolNetworks of [
    undefined,
    [],
    ["eip155:1"],
    ["eip155:42161", "eip155:42161"],
    "eip155:421614",
  ]) {
    expect(valid({ ...dips, protocolNetworks })).toBe(false);
  }
  expect(valid({ ...dips, kind: "studio" })).toBe(false);
  expect(valid({ ...dips, provider: "unknown" })).toBe(false);
  expect(
    valid({
      ...dips,
      queryUrls: { subgraphId: "https://a", deploymentId: "https://b" },
    }),
  ).toBe(false);
});
test("older feeds omit DIPS and retain compatible gateways", () => {
  const provider = "https://gateway.thegraph.com/api";
  const gateway = {
    kind: "gateway",
    provider,
    queryUrls: {
      subgraphId: provider + "/{API_KEY}/subgraphs/id/{SUBGRAPH_ID}",
      deploymentId: provider + "/{API_KEY}/deployments/id/{DEPLOYMENT_ID}",
    },
  };
  const other = { ...gateway, provider: "https://other.example" };
  const studio = {
    kind: "studio",
    provider: "https://api.studio.thegraph.com/deploy",
  };
  const network = {
    services: { subgraphs: [dips, studio, gateway, other] },
  } as Network;
  expect(backportNetwork(network, "0.8").services.subgraphs).toEqual([
    studio,
    { kind: "gateway", provider },
  ]);
  expect(backportNetwork(network, "0.9").services.subgraphs).toEqual([
    studio,
    gateway,
    other,
  ]);
  expect(network.services.subgraphs).toHaveLength(4);
});
