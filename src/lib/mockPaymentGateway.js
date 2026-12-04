export function createMockPaymentGateway({ shouldDecline = false } = {}) {
  return {
    async charge({ amountCents, bookingId, userId }) {
      if (
        !Number.isSafeInteger(amountCents) ||
        amountCents < 0 ||
        !bookingId ||
        !userId
      ) {
        throw new Error("Invalid payment details");
      }

      if (shouldDecline) {
        return {
          success: false,
          status: "declined",
          message: "Payment was declined",
        };
      }

      return {
        success: true,
        status: "successful",
        reference: `MOCK-${bookingId}`,
        amountCents,
      };
    },
  };
}
