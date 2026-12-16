import { EventEmitter } from "node:events";

export interface SubmissionCreatedEvent {
  id: string;
  kode: string;
  judulKarya: string;
  createdAt: Date;
}

class SubmissionEventBus extends EventEmitter {
  emitCreated(payload: SubmissionCreatedEvent) {
    this.emit("created", payload);
  }

  onCreated(listener: (payload: SubmissionCreatedEvent) => void): () => void {
    this.on("created", listener);
    return () => {
      this.off("created", listener);
    };
  }
}

export const submissionEvents = new SubmissionEventBus();
