import { Inject, Injectable, Logger } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';

import { CONFIG, type AppConfig } from '../config.js';

export interface Email {
  to: string;
  subject: string;
  text: string;
}

@Injectable()
export class Mailer {
  private readonly logger = new Logger(Mailer.name);
  private readonly transport: Transporter | null;

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {
    const { smtp } = config;
    this.transport = smtp
      ? createTransport({
          host: smtp.host,
          port: smtp.port,
          secure: smtp.port === 465,
          requireTLS: smtp.port !== 465,
          auth: smtp.user ? { user: smtp.user, pass: smtp.password } : undefined,
        })
      : null;
  }

  /**
   * Nunca rechaza: un SMTP caído no tiene que romper algo ya respondido. Quien
   * llama no la espera, así la respuesta no delata si el email existe.
   */
  async send(email: Email): Promise<void> {
    if (!this.transport) {
      // El cuerpo puede llevar un link de reseteo: en producción no se loguea.
      const body = this.config.isProduction ? '' : `\n${email.text}`;
      this.logger.warn(`SMTP sin configurar, no se envía "${email.subject}"${body}`);
      return;
    }
    try {
      await this.transport.sendMail({ from: this.config.smtp?.from, ...email });
    } catch (error) {
      this.logger.error(`No se pudo enviar "${email.subject}"`, error);
    }
  }
}
