import { parse } from "@libs/xml";
import z from "zod";
import log from "./logger.ts";
import { zodToJsonSchema } from "npm:zod-to-json-schema";

const decoder = new TextDecoder();
export interface App {
  name: string;
  path: string;
  actions?: Action[];
  resources?: Resource[];
}
export interface Action {
  name: string;
  description: string;
  run: Function;
  title: string;
  args: any;
}
export interface Resource {
  name: string;
  schema?: z.ZodType;
  get: Function;
}
const BASIC_TYPES = {
  "integer": z.number(),
  "real": z.number(),
  "text": z.string(),
  "boolean": z.boolean(),
  "list": z.array(z.unknown()),
  "date": z.date(),
  "file": z.file(),
  "specifier": z.any(),
};
const isAppRunning = async (path: string): Promise<null | string> => {
  const ps = (new Deno.Command("ps", {
    args: [
      "-ef",
    ],
    stdout: "piped",
    stderr: "null",
  })).spawn();
  const psOut = decoder.decode((await ps.output()).stdout);
  const lines = psOut.split("\n");
  const appLine = lines.find((line) =>
    line.includes(path + "/Contents/MacOS/")
  );
  if (appLine) {
    const pid = appLine.split(" ").filter((i) => i)[1];
    return pid;
  } else {
    return null;
  }
};
const treeToZod = (elem: any, suite: any): z.ZodType => {
  //@ts-ignore weird zod shit
  if (BASIC_TYPES[elem["@type"]]) {
    //@ts-ignore weird zod shit
    return BASIC_TYPES[elem["@type"]];
  } else {
    const child = suite.class.find((i: any) => {
      return i["@name"] == (elem["@type"] ? elem["@type"] : elem.type["@type"]);
    });
    if (!child) {
      const enu = suite.enumeration.find((i: any) => {
        return i["@name"] == elem["@type"];
      });
      if (!enu) {
        return z.any();
      }
      return z.enum(enu.enumerator.map((i: any) => i["@name"]));
    }
    if (elem["@type"] == child["@name"]) {
      // console.log(
      //   `(elem["@type"] == child["@name"]`,
      //   elem["@type"],
      //   child["@name"],
      // );
      return z.any();
    }
    const keys = Array.isArray(child.property)
      ? child.property.map((i: any) => i["@name"])
      : [child.property["@name"]];
    const values = Array.isArray(child.property)
      ? child.property.map((i: any) => treeToZod(i, suite))
      : [child.property];
    const resultObject = keys.reduce((obj: any, key: any, index: any) => {
      obj[key] = values[index];
      return obj;
    }, {});
    return z.object(resultObject);
  }
};
const getApps = async (): Promise<App[]> => {
  const cmd = new Deno.Command("mdfind", {
    args: [`kMDItemContentType == 'com.apple.application-bundle'`],
    stdout: "piped",
    stderr: "null",
  });
  const out = (decoder.decode((await (cmd.spawn()).output()).stdout)).split(
    "\n",
  );
  const apps = out.map((i) => ({
    name: i.split("/").pop()?.replace(".app", ""),
    path: i,
  } as App)).filter((i) =>
    !(i.path.includes("CoreServices") ||
      i.path.includes("Input Methods") ||
      i.path.includes("PrivateFrameworks") ||
      i.path.includes("Application Support") ||
      i.path.includes("Developer/Xcode/DerivedData") ||
      i.path.includes(".framework") ||
      i.path.match(/\.app\/.*\.app/))
  );
  return apps;
};
const getActions = async (app: App): Promise<
  {
    actions: Action[];
    resources: Resource[];
  } | undefined
> => {
  const wasRunning = await isAppRunning(app.path);
  const command = (new Deno.Command("sdef", {
    args: [
      app.path,
    ],
    stdout: "piped",
    stderr: "null",
  })).spawn();
  const commandOutput = await command.output();
  if (commandOutput.code !== 0) return { actions: [], resources: [] };
  const out = decoder.decode(commandOutput.stdout);
  const isRunningNow = await isAppRunning(app.path);
  if (isRunningNow && !wasRunning) {
    const kill = (new Deno.Command("kill", {
      args: [
        isRunningNow,
      ],
      stdout: "piped",
      stderr: "piped",
    })).spawn();
    await kill.output();
  }
  const xml: any = parse(out);
  log(xml);
  const suite = Array.isArray(xml.dictionary.suite)
    ? xml.dictionary.suite.find((i: any) =>
      i["@description"]?.includes(app.name)
    )
    : xml.dictionary.suite;
  return {
    actions: suite.command
      ? (Array.isArray(suite.command)
        ? suite.command.map(
          (i: any) => {
            return ({
              name: app.name.toLowerCase().replaceAll(" ", "_") + "_" +
                i["@name"].toLowerCase().replaceAll(" ", "_"),
              description: i["@description"],
              title: app.name + ": " + i["@name"],
              args: {
                directParam: i["direct-parameter"],
                params: Object.fromEntries([[i["parameter"]["@name"]], i["parameter"]])
              },
              async run(args: any) {
                const command = new Deno.Command("osascript", {
                  args: [
                    "-e",
                    `tell application "${app.name}" to ${i["@name"]} ${args.directParam || ""} ${args.params ? Object.entries(args.params).map(entry => entry[0] + entry[1]) : ""}`,
                  ],
                  stdout: "piped",
                  stderr: "null",
                });
                const output = await (command.spawn()).output();

                return JSON.stringify({
                  success: output.code == 0,
                  output: decoder.decode(output.stdout),
                });
              },
            } as Action);
          },
        )
        : [suite.command].map(
          (i: any) => {
            return ({
              name: app.name.toLowerCase().replaceAll(" ", "_") + "_" +
                i["@name"].toLowerCase().replaceAll(" ", "_"),
              description: i["@description"],
              title: app.name + ": " + i["@name"],
              args: {
                directParam: i["direct-parameter"],
                params: Object.fromEntries([[i["parameter"]["@name"]], i["parameter"]])
              },
              async run(args: any) {
                const command = new Deno.Command("osascript", {
                  args: [
                    "-e",
                    `tell application "${app.name}" to ${i["@name"]} ${args.directParam || ""} ${args.params ? Object.entries(args.params).map(entry => entry[0] + entry[1]) : ""}`,
                  ],
                  stdout: "piped",
                  stderr: "null", 
                });
                const output = await (command.spawn()).output();

                return JSON.stringify({
                  success: output.code == 0,
                  output: decoder.decode(output.stdout),
                });
              },
            } as Action);
          },
        ))
      : [],
    resources: [
      ...((Array.isArray(suite["class-extension"]?.element)
          ? suite["class-extension"]?.element
          : [suite["class-extension"]?.element]).filter((i: any) => i)
          .length !== 0
        ? (Array.isArray(suite["class-extension"]?.element)
          ? suite["class-extension"]?.element
          : [suite["class-extension"]?.element])
        : []),
      ...(
        (() => {
          const classes = Array.isArray(suite.class)
            ? suite.class
            : suite.class
            ? [suite.class]
            : [];
          const found = classes.find((i: any) => i["@name"] === "application");
          const prop = found?.property;
          return Array.isArray(prop) ? prop : prop ? [prop] : [];
        })()
      ),
    ].map((elem: any) => {
      return {
        name: elem["@name"],
        schema: treeToZod(elem, suite),
        async get(arr: string[]) {
          const command = new Deno.Command("osascript", {
            args: [
              "-e",
              `tell application "${app.name}" to ${
                arr.toReversed().join(" of ")
              }`,
            ],
            stdout: "piped",
            stderr: "null",
          });
          const output = await (command.spawn()).output();
          return JSON.stringify({
            success: output.code == 0,
            output: decoder.decode(output.stdout),
          });
        },
      } as Resource;
    }),
  };
};

export default async function () {
  const apps = await getApps();

  const appsWithActions: App[] = [];
  for (const app of apps) {
    // @TODO stop hardcoding, find values
    if (app.name == "Calendar") {
      app.name = "iCal";
    }
    const appAttrs = await getActions(app);
    app.actions = appAttrs?.actions;
    app.resources = appAttrs?.resources;
    if (app.actions || app.resources) {
      appsWithActions.push(app);
    }
  }
      return appsWithActions;

}

// const apps = await getApps();

// const appsWithActions: App[] = [];
// for (const app of apps) {
//   // @TODO stop hardcoding, find values
//   if (app.name == "Calendar") {
//     app.name = "iCal";
//   }
//   const appAttrs = await getActions(app);
//   app.actions = appAttrs?.actions;
//   app.resources = appAttrs?.resources;
//   if (app.actions || app.resources) {
//     appsWithActions.push(app);
//   }
// }

// console.log(JSON.stringify(appsWithActions));
