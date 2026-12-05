import type { Response } from 'express';
import type { StudioSseEvent } from '@shared/types';

class StudioEventBus {
  private clients = new Set<Response>();

  subscribe(res: Response): () => void {
    this.clients.add(res);
    return () => {
      this.clients.delete(res);
    };
  }

  emit(event: StudioSseEvent): void {
    const payload = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of Array.from(this.clients)) {
      try {
        res.write(payload);
      } catch {
        this.clients.delete(res);
      }
    }
  }
}

export const eventBus = new StudioEventBus();
