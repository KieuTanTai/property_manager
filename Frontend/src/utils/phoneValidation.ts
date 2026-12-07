export const VIETNAMESE_PHONE_NUMBER_PATTERN = "^0[235789][0-9]{8}$"
export const VIETNAMESE_PHONE_NUMBER_ERROR = "Nhập số hợp lệ gồm 10 chữ số, bắt đầu bằng 02, 03, 05, 07, 08 hoặc 09."

const vietnamesePhoneNumberRegex = new RegExp(VIETNAMESE_PHONE_NUMBER_PATTERN)

export function isVietnamesePhoneNumberValid(phoneNumber: string) {
    return vietnamesePhoneNumberRegex.test(phoneNumber.trim())
}
