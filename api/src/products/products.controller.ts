import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import type { z } from 'zod';

import { AdminGuard } from '../auth/auth.guards.js';
import { ZodPipe } from '../common/http.js';
import { IdPipe } from '../common/id.js';
import {
  createProductSchema,
  imageOrderSchema,
  imageRead,
  productRead,
  updateProductSchema,
} from './products.schemas.js';
import { MAX_IMAGES_PER_PRODUCT, ProductsService, type UploadedImage } from './products.service.js';

const MAX_IMAGE_BYTES = 15 * 1024 * 1024;

// En memoria: los originales nunca tocan el disco. El guard corre antes, así
// que solo un admin puede hacer que se lea una subida.
const ImageUpload = () =>
  FilesInterceptor('files', MAX_IMAGES_PER_PRODUCT, {
    limits: { fileSize: MAX_IMAGE_BYTES },
    // Sin esto, un nombre con acentos sale roto en los mensajes de error.
    defParamCharset: 'utf8',
  });

@Controller('api/v1/products')
export class ProductsController {
  constructor(@Inject(ProductsService) private readonly products: ProductsService) {}

  @Get()
  async list() {
    return (await this.products.list()).map(productRead);
  }

  // Antes que `:id`, para que "all" no se lea como un id.
  @Get('all')
  @UseGuards(AdminGuard)
  async listAll() {
    return (await this.products.list({ includeInactive: true })).map(productRead);
  }

  @Get(':id')
  async getOne(@Param('id', IdPipe) id: number) {
    return productRead(await this.products.getActive(id));
  }

  @Post()
  @UseGuards(AdminGuard)
  async create(
    @Body(new ZodPipe(createProductSchema)) body: z.output<typeof createProductSchema>,
  ) {
    return productRead(await this.products.create(body));
  }

  @Patch(':id')
  @UseGuards(AdminGuard)
  async update(
    @Param('id', IdPipe) id: number,
    @Body(new ZodPipe(updateProductSchema)) body: z.output<typeof updateProductSchema>,
  ) {
    return productRead(await this.products.update(id, body));
  }

  /** No borra: lo pausa y lo devuelve con `isActive: false`. */
  @Delete(':id')
  @UseGuards(AdminGuard)
  async pause(@Param('id', IdPipe) id: number) {
    return productRead(await this.products.pause(id));
  }

  @Post(':id/images')
  @UseGuards(AdminGuard)
  @UseInterceptors(ImageUpload())
  async addImages(
    @Param('id', IdPipe) id: number,
    @UploadedFiles() files: UploadedImage[] | undefined,
  ) {
    return (await this.products.addImages(id, files ?? [])).map(imageRead);
  }

  @Put(':id/images/order')
  @UseGuards(AdminGuard)
  async reorderImages(
    @Param('id', IdPipe) id: number,
    @Body(new ZodPipe(imageOrderSchema)) body: z.output<typeof imageOrderSchema>,
  ) {
    return productRead(await this.products.reorderImages(id, body.imageIds));
  }

  @Delete(':id/images/:imageId')
  @HttpCode(204)
  @UseGuards(AdminGuard)
  async deleteImage(@Param('id', IdPipe) id: number, @Param('imageId') imageId: string) {
    await this.products.deleteImage(id, imageId);
  }
}
