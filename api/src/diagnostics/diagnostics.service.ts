import { Inject, Injectable, Logger } from '@nestjs/common';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONFIG, type AppConfig } from '../config.js';
import { PrismaService } from '../prisma.service.js';

type Check = { ok: boolean } & Record<string, unknown>;

export interface DiagnosticsReport {
  mysql: Check;
  uploads: Check;
  images: Check;
  runtime: Record<string, unknown>;
}

const MARKER = 'deploys.json';

@Injectable()
export class DiagnosticsService {
  private readonly logger = new Logger(DiagnosticsService.name);

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(PrismaService) private readonly prisma: PrismaService,
  ) {}

  async run(): Promise<DiagnosticsReport> {
    return {
      mysql: await this.check('mysql', () => this.mysql()),
      uploads: await this.check('uploads', () => this.uploads()),
      images: await this.check('images', () => this.images()),
      runtime: {
        node: process.version,
        platform: `${process.platform}-${process.arch}`,
        memoryMb: Math.round(process.memoryUsage.rss() / 1024 / 1024),
        appDir: process.cwd(),
      },
    };
  }

  /** Un chequeo que falla se informa; no tiene que tapar a los demás. */
  private async check(name: string, run: () => Promise<Record<string, unknown>>): Promise<Check> {
    try {
      return { ok: true, ...(await run()) };
    } catch (error) {
      this.logger.error(`Falló el chequeo "${name}"`, error);
      return { ok: false, error: error instanceof Error ? error.message : String(error) };
    }
  }

  private async mysql(): Promise<Record<string, unknown>> {
    const [row] = await this.prisma.$queryRaw<{ version: string }[]>`SELECT VERSION() AS version`;
    // Falla si no se aplicaron las migraciones.
    return { version: row?.version, products: await this.prisma.product.count() };
  }

  /**
   * Anota cada build en un archivo de la carpeta de fotos. Si después de un
   * segundo deploy el primero sigue ahí, la carpeta sobrevive a los deploys.
   */
  private async uploads(): Promise<Record<string, unknown>> {
    const dir = this.config.uploadsDir;
    await mkdir(dir, { recursive: true });
    const marker = join(dir, MARKER);

    const builds = await readFile(marker, 'utf8').then(
      (text) => JSON.parse(text) as string[],
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [] as string[];
        throw error;
      },
    );
    const current = (await stat(fileURLToPath(import.meta.url))).mtime.toISOString();
    if (!builds.includes(current)) {
      builds.push(current);
      await writeFile(marker, JSON.stringify(builds), { mode: 0o600 });
    }
    return { dir, builds, survivesDeploys: builds.length > 1 ? true : 'falta otro deploy' };
  }

  private async images(): Promise<Record<string, unknown>> {
    // Import dinámico: si sharp no anda en este servidor, que lo diga el
    // informe en vez de no arrancar la app.
    const { default: sharp } = await import('sharp');
    const started = performance.now();
    const photo = await sharp({
      create: { width: 2400, height: 2400, channels: 3, background: '#c33' },
    })
      .jpeg()
      .toBuffer();
    const { info } = await sharp(photo)
      .resize(1600, 1600, { fit: 'inside' })
      .webp()
      .toBuffer({ resolveWithObject: true });
    return {
      format: info.format,
      size: `${info.width}x${info.height}`,
      ms: Math.round(performance.now() - started),
      libvips: sharp.versions.vips,
    };
  }
}
