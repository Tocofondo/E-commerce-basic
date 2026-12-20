import { Injectable } from '@angular/core';
import { CartItem } from '../models/cart.model';
import { Order } from '../models/order.model';
import { ADMIN_WHATSAPP } from '../config/app.config.constants';
import { normalizeArPhone } from '../phone';
import { formatPesos } from '../../shared/store/pesos.pipe';

@Injectable({ providedIn: 'root' })
export class WhatsappService {
  /** `false` mientras ADMIN_WHATSAPP siga con el placeholder: el checkout no
   * muestra un botón que abriría un chat con un número inexistente. */
  readonly adminConfigured = /^549\d{10}$/.test(ADMIN_WHATSAPP);

  /** El carrito como pedido (modo catálogo): no queda registrado en la tienda. */
  buildCartLink(items: CartItem[], total: number, customerName?: string): string {
    const lines = [
      '¡Hola! Quiero hacer este pedido:',
      '',
      ...items.map(i => `- ${i.qty}x ${i.product.name} (${formatPesos(i.product.price)} c/u)`),
      '',
      `Total: ${formatPesos(total)}`,
    ];
    if (customerName) lines.push(`Nombre: ${customerName}`);
    return this.linkToAdmin(lines.join('\n'));
  }

  /** Botón de arrepentimiento en modo catálogo. */
  buildWithdrawalLink(): string {
    return this.linkToAdmin('Hola, quiero arrepentirme de una compra. Mi nombre y lo que compré:');
  }

  private linkToAdmin(message: string): string {
    return `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(message)}`;
  }

  buildOrderMessage(order: Order): string {
    const lines = [
      `Nuevo pedido #${order.id}`,
      ...order.items.map(i => `- ${i.qty}x ${i.product.name} (${formatPesos(i.product.price)})`),
      ...(order.discountTotal > 0
        ? [
            `Subtotal: ${formatPesos(order.subtotal)}`,
            ...order.discounts.map(d => `${d.label}: -${formatPesos(d.amount)}`),
          ]
        : []),
      `Total: ${formatPesos(order.total)}`,
      '',
      `Cliente: ${order.shipping.fullName}`,
      `Dirección: ${order.shipping.address}, ${order.shipping.city} (${order.shipping.postalCode})`,
    ];
    if (order.shipping.phone) lines.push(`Teléfono: ${order.shipping.phone}`);
    if (order.customerEmail) lines.push(`Email: ${order.customerEmail}`);
    return lines.join('\n');
  }

  buildOrderLink(order: Order): string {
    return this.linkToAdmin(this.buildOrderMessage(order));
  }

  /** Para que un invitado (sin "mis pedidos") pida cancelar su pedido. */
  buildCancelLink(order: Order): string {
    return this.linkToAdmin(`Hola, quiero cancelar mi pedido #${order.id} (a nombre de ${order.shipping.fullName}).`);
  }

  /** Link para escribirle al cliente, o `null` si no dejó teléfono o el que
   * cargó no se puede pasar a formato internacional (pedidos anteriores a la
   * validación). */
  buildCustomerLink(order: Order): string | null {
    if (!order.shipping.phone) return null;
    const phone = normalizeArPhone(order.shipping.phone);
    if (!phone) return null;
    const message = encodeURIComponent(`Hola ${order.shipping.fullName}, te contactamos por tu pedido #${order.id}.`);
    return `https://wa.me/${phone}?text=${message}`;
  }
}
