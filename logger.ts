export default function log(thing: any) {
    Deno.writeTextFileSync("log.txt", JSON.stringify(thing) +"\n", { append: true });
}