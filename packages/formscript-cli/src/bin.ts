#!/usr/bin/env node
import { consoleIo } from './io.js';
import { runCli } from './index.js';

process.exitCode = runCli(process.argv.slice(2), consoleIo);
