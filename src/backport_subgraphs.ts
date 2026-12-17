#!/usr/bin/env bun
// Older schemas do not accept DIPS. Only v0.9 supports gateway templates.
import fs from "fs";
import path from "path";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import type { Network, SubgraphsService } from "./types/registry";
import { loadNetworks } from "./utils/fs";
import { getVersionFilenames } from "./utils/versions";
import { byCaip2Id } from "./generate";

type Minor = "0.8" | "0.9";

/**
 * Whether a v0.8 consumer, which derives query URLs from `provider`, reaches
 * the same endpoints the entry's `queryUrls` name
 */
function hasV08xQueryUrls({ kind, provider, queryUrls }: SubgraphsService) {
  if (kind !== "gateway") return true;
  return (
    queryUrls?.subgraphId ===
      `${provider}/{API_KEY}/subgraphs/id/{SUBGRAPH_ID}` &&
    queryUrls?.deploymentId ===
      `${provider}/{API_KEY}/deployments/id/{DEPLOYMENT_ID}`
  );
}

export function backportNetwork(network: Network, minor: Minor): Network {
  const entries = network.services.subgraphs?.filter(
    (entry) => entry.kind !== "dips",
  );
  if (!entries) return network;
  const subgraphs =
    minor === "0.9"
      ? entries
      : entries
          .filter(hasV08xQueryUrls)
          .map(({ queryUrls, ...entry }) => entry);
  return { ...network, services: { ...network.services, subgraphs } };
}

function main(minor: Minor) {
  const { filenameLatestMinor, filenameRegistrySchema } = getVersionFilenames(
    `${minor}.0`,
  );
  const read = (filename: string) =>
    JSON.parse(fs.readFileSync(path.join("public", filename), "utf-8"));
  const previous = read(filenameLatestMinor);
  const [major, currentMinor, patch] = previous.version.split(".");
  if (`${major}.${currentMinor}` !== minor || !/^\d+$/.test(patch))
    throw new Error(`Invalid version in ${filenameLatestMinor}`);
  const version = `${minor}.${Number(patch) + 1}`;
  const { filenameLatestPatch } = getVersionFilenames(version);
  const registry = {
    ...previous,
    version,
    updatedAt: new Date().toISOString(),
    networks: loadNetworks("registry")
      .sort(byCaip2Id)
      .map((network) => backportNetwork(network, minor)),
  };
  const ajv = new Ajv({ strict: true });
  addFormats(ajv);
  const validate = ajv.compile(read(filenameRegistrySchema));
  if (!validate(registry))
    throw new Error(
      `Invalid v${minor} backport: ${ajv.errorsText(validate.errors)}`,
    );
  const content = JSON.stringify(registry, null, 2) + "\n";
  for (const name of [filenameLatestMinor, filenameLatestPatch]) {
    fs.writeFileSync(path.join("public", name), content);
    console.log(`Generated ${name}`);
  }
}

if (import.meta.main) {
  const minor = process.argv[2];
  if (minor !== "0.8" && minor !== "0.9") throw new Error("Specify 0.8 or 0.9");
  main(minor);
}
