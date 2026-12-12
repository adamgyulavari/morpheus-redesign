'use client';

import { useField } from '@payloadcms/ui';
import { useEffect } from 'react';

/**
 * Shown with "Saját foglalás" (the group's condition): the moment it is chosen, the empty price,
 * seats and ticket limit get the defaults, to keep or change before saving. Renders nothing.
 */
export function FillBookingDefaults({
  price,
  seats,
  maxPerBooking,
}: {
  price: number;
  seats: number;
  maxPerBooking: number;
}) {
  const priceField = useField<number | null>({ path: 'booking.price' });
  const seatsField = useField<number | null>({ path: 'booking.seats' });
  const maxField = useField<number | null>({ path: 'booking.maxPerBooking' });
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the group appears
  useEffect(() => {
    if (priceField.value == null) priceField.setValue(price);
    if (seatsField.value == null) seatsField.setValue(seats);
    if (maxField.value == null) maxField.setValue(maxPerBooking);
  }, []);
  return null;
}
