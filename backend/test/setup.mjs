import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

let mongoServer;

function findLocalWindowsMongod() {
  if (process.platform !== 'win32') return undefined;
  const baseDir = 'C:\\Program Files\\MongoDB\\Server';
  if (!existsSync(baseDir)) return undefined;
  try {
    const versions = readdirSync(baseDir).sort().reverse();
    for (const ver of versions) {
      const candidate = join(baseDir, ver, 'bin', 'mongod.exe');
      if (existsSync(candidate)) return candidate;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function hasCachedMongoBinary() {
  const cacheDir = join(homedir(), '.cache', 'mongodb-binaries');
  if (!existsSync(cacheDir)) return false;
  try {
    return readdirSync(cacheDir).some(
      (name) => /^mongod(\.exe)?$/i.test(name) || (/mongod/i.test(name) && !name.endsWith('.downloading') && !name.endsWith('.lock') && !name.endsWith('.zip'))
    );
  } catch {
    return false;
  }
}

before(async function () {
  this.timeout(60000);
  const explicitBinary = process.env.MONGOMS_SYSTEM_BINARY;
  const localBinary = !explicitBinary && !hasCachedMongoBinary() ? findLocalWindowsMongod() : undefined;
  const systemBinary = explicitBinary || localBinary;

  mongoServer = await MongoMemoryServer.create({
    ...(systemBinary ? { binary: { systemBinary } } : {}),
    instance: {
      launchTimeout: 60000,
      ...(systemBinary ? { storageEngine: 'wiredTiger' } : {}),
    },
  });
  const uri = mongoServer.getUri();
  process.env.MONGODB_URI = uri;
  await mongoose.connect(uri, { dbName: 'test' });
});

after(async () => {
  await mongoose.disconnect();
  if (mongoServer) await mongoServer.stop();
});
