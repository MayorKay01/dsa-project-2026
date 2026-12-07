export function createMockPaymentGateway({
  shouldDecline = false,
  shouldRefundFail = false,
} = {}) {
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

    async refund({ amountCents, bookingId }) {
      if (
        !Number.isSafeInteger(amountCents) ||
        amountCents < 0 ||
        !bookingId
      ) {
        throw new Error("Invalid refund details");
      }

      if (shouldRefundFail) {
        return {
          success: false,
          status: "failed",
          message: "Refund was declined",
        };
      }

      return {
        success: true,
        status: "refunded",
        reference: `MOCK-REFUND-${bookingId}`,
        amountCents,
      };
    },
  };
}
