"use strict";
const { spawn } = require("node:child_process");
const readline = require("node:readline");

function createNeural(binary, python, cwd, folder) {
  let worker, pending, idle;
  function close() {
    clearTimeout(idle);
    worker?.kill();
    worker = null;
    pending?.reject(new Error("Local voice stopped"));
    pending = null;
  }
  function start() {
    const args = binary ? [] : ["-m", "gateway"];
    const proc = spawn(binary || python, [...args, "--neural-voice", folder], {
      cwd: binary ? undefined : cwd, windowsHide: true, stdio: ["pipe", "pipe", "ignore"],
    });
    worker = proc;
    const fail = () => { if (proc === worker) close(); };
    proc.once("error", fail);
    proc.once("exit", fail);
    proc.stdin.on("error", fail);
    readline.createInterface({ input: proc.stdout }).on("line", line => {
      if (proc !== worker || !pending || !line.startsWith("NYX:")) return;
      clearTimeout(idle);
      const value = line.slice(4);
      if (value === "error") pending.reject(new Error("Local voice unavailable"));
      else pending.resolve(value);
      pending = null;
      idle = setTimeout(close, 120000);
    });
  }
  function request(data) {
    if (pending) throw new Error("Voice busy");
    if (!worker) start();
    clearTimeout(idle);
    idle = setTimeout(close, data.install ? 600000 : 60000);
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      worker.stdin.write(JSON.stringify(data) + "\n");
    });
  }
  return { request, close };
}
module.exports = { createNeural };
