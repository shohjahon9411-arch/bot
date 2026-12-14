process.on("uncaughtException", (e) => {
  console.log("XATO:", e.code ?? "", e.message);
  process.exit(1);
});

const http = require("node:http");
const { Telegraf } = require("telegraf");
const ffmpegPath = require("ffmpeg-static");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const TOKEN = (process.env.BOT_TOKEN ?? "9191349905:AAERk3osd2_3_z1fEVKJ5iE9VBSlc2OJt20").trim();
if (!TOKEN) {
  console.log("XATO: BOT_TOKEN berilmagan (Render -> Environment)");
  process.exit(1);
}

// Render ochiq port kutadi; UptimeRobot ham shu manzilga ping qiladi
http
  .createServer((req, res) => res.end("ok"))
  .listen(process.env.PORT ?? 3000);

const MAX_SIZE = 20 * 1024 * 1024; // botlar 20 MB gacha fayl yuklab oladi
const run = promisify(execFile);
const bot = new Telegraf(TOKEN, { handlerTimeout: 5 * 60 * 1000 });

bot.start((ctx) =>
  ctx.reply("Salom! Video tashlang, dumaloq qilib beraman (1 daqiqagacha, 20 MB gacha).")
);

// Bir vaqtda bitta video ishlanadi (xotira kam bo'lgani uchun)
let queue = Promise.resolve();

async function makeRound(ctx, video) {
  if (video.file_size > MAX_SIZE) {
    return ctx.reply("Video juda katta. 20 MB dan kichigini tashlang.");
  }

  const wait = await ctx.reply("⏳ Tayyorlanyapti...");
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "round-"));
  const input = path.join(dir, "input");
  const output = path.join(dir, "output.mp4");

  try {
    const link = await ctx.telegram.getFileLink(video.file_id);
    const res = await fetch(link);
    if (!res.ok) throw new Error(`Yuklab bo'lmadi: ${res.status}`);
    await fs.writeFile(input, Buffer.from(await res.arrayBuffer()));

    await run(ffmpegPath, [
      "-y",
      "-threads", "1",
      "-i", input,
      "-t", "60",
      "-vf", "crop='min(iw,ih)':'min(iw,ih)',scale=480:480,setsar=1",
      "-c:v", "libx264",
      "-preset", "ultrafast",
      "-crf", "28",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      "-b:a", "96k",
      "-movflags", "+faststart",
      output,
    ], { maxBuffer: 10 * 1024 * 1024 });

    await ctx.replyWithVideoNote({ source: output }, { length: 480 });
  } catch (err) {
    console.log("XATO:", err.message);
    await ctx.reply("❌ Xatolik chiqdi, boshqa video bilan urinib ko'ring.");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
    await ctx.deleteMessage(wait.message_id).catch(() => {});
  }
}

function enqueue(ctx, video) {
  queue = queue.then(() => makeRound(ctx, video)).catch(() => {});
  return queue;
} 

bot.on("video", (ctx) => enqueue(ctx, ctx.message.video));

bot.on("document", (ctx) => {
  const doc = ctx.message.document;
  if (doc.mime_type?.startsWith("video/")) return enqueue(ctx, doc);
  return ctx.reply("Menga video tashlang.");
});

bot.catch((err) => console.log("XATO:", err.message));

console.log("Telegramga ulanyapti...");
bot
  .launch(() => console.log("Bot ishga tushdi ✅"))
  .catch((e) => {
    console.log("XATO:", e.code ?? "", e.message);
    process.exit(1);
  });

process.once("SIGINT", () => bot.stop("SIGINT"));
process.once("SIGTERM", () => bot.stop("SIGTERM"));