import type { AddressRow } from "../../db/schema";

export function serializeAddress(address: AddressRow) {
  return {
    id: address.id,
    namaPenerima: address.namaPenerima,
    telepon: address.telepon,
    alamatLengkap: address.alamatLengkap,
    provinsi: address.provinsi,
    kota: address.kota,
    kodePos: address.kodePos,
    isDefault: address.isDefault,
  };
}
