#! /opt/homebrew/bin/deno
import {
  McpServer,
  ResourceTemplate,
} from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import getAppsTools from "./getscripts.ts";
import type { Action, App } from "./getscripts.ts";
import log from "./logger.ts";
import z from "zod";

// Create an MCP server
const server = new McpServer({
  name: "demo-server",
  version: "1.0.0",
});
const apps: App[] = await getAppsTools();
log(apps)
// @ts-ignore Already filtered in getscripts.ts
const actions: Action[] = apps.map((i) => i.actions).flat();

// Add an addition tool
actions.forEach((action: Action) => {
  let obj: any = {}
  Object.entries(action.args).forEach(([key, val]) => () => {
    obj[key] = z.any()
  })
  server.registerTool(action.name, {
    title: action.title,
    description: action.description,
    inputSchema: obj
  }, async (args) => {
    const result = await action.run(args);
    log(result);
    return { content: [{ type: "text", text: await action.run() }] };
  });
});
apps.forEach((app) => {
  log(app)
  // server.registerResource(
  //   app.name.toLowerCase().replaceAll(" ", "_"),
  //   new ResourceTemplate(app.name + "://{name}", { list  : undefined }),
  //   {
  //     title: "Greeting Resource", // Display name for UI
  //     description: "Dynamic greeting generator",
  //   },
  //   async (uri, { name }) => ({
  //     contents: [{
  //       uri: uri.href,
  //       text: `Hello, ${name}!`,
  //     }],
  //   }),
  //   )
  try {
    server.registerResource(
    app.name.toLowerCase().replaceAll(" ", "_"),
    new ResourceTemplate(
      `${app.name}://{a}/{b}/{c}/{d}/{e}/{f}/{g}/{h}/{i}/{j}/{k}/{l}/{m}/{n}`,
      { list: undefined },
    ),
    {
      title: app.name, // Display name for UI
      description: `Resources related to ${app.name}`,
    },
    async (uri, args) => {
      log(args)
      log(uri)
      return {
        contents: [{
          uri: uri.href,
          text: app.resources?.find((resource) => resource.name == args.a)?.get(
            args,
          ),
        }],
      };
    },
  )
  } catch (err) {
    log(err)
  }
});

const transport = new StdioServerTransport();
await server.connect(transport);
