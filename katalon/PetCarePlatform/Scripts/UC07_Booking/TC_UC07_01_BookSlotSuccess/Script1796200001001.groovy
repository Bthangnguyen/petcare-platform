import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject

import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

import com.kms.katalon.core.testobject.ConditionType
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

import internal.GlobalVariable as GlobalVariable

TestObject byXPath(String name, String xpath) {
    TestObject to = new TestObject(name)
    to.addProperty('xpath', ConditionType.EQUALS, xpath)
    return to
}

int timeout = (GlobalVariable.DEFAULT_TIMEOUT ?: 10) as int

// Happy Paws Pet Spa operates Mon-Sat; pick a future working date (+3 days, skip Sunday) in Asia/Ho_Chi_Minh.
LocalDate target = LocalDate.now(ZoneId.of('Asia/Ho_Chi_Minh')).plusDays(3)
if (target.getDayOfWeek() == DayOfWeek.SUNDAY) {
    target = target.plusDays(1)
}
String isoDate = target.format(DateTimeFormatter.ISO_LOCAL_DATE)
String displayDate = target.format(DateTimeFormatter.ofPattern('dd/MM/yyyy'))

WebUI.openBrowser('')

try {
    WebUI.maximizeWindow()
    WebUI.navigateToUrl("${GlobalVariable.BASE_URL}/login")

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_LoginHeading'), timeout)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Email'), GlobalVariable.OWNER_EMAIL)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Password'), GlobalVariable.OWNER_PASSWORD)
    WebUI.click(findTestObject('Object Repository/UC02_Login/btn_LoginSubmit'))
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_OwnerGreeting'), timeout)

    WebUI.navigateToUrl("${GlobalVariable.BASE_URL}/facilities")
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/h1_FacilitiesHeading'), timeout)
    WebUI.click(findTestObject('Object Repository/UC07_Booking/link_FacilitySpa'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/h2_BookingTitle'), timeout)
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/radio_ServiceTamVeSinh'), timeout)
    WebUI.click(findTestObject('Object Repository/UC07_Booking/radio_ServiceTamVeSinh'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/select_Pet'), timeout)
    WebUI.waitForElementPresent(byXPath('opt_Milo', "//select[@id='petId']/option[contains(.,'Milo')]"), timeout)
    WebUI.selectOptionByLabel(findTestObject('Object Repository/UC07_Booking/select_Pet'), 'Milo (Chó)', false)

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/input_Date'), timeout)
    String setDateJs = 'var el = document.getElementById("date"); var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set; setter.call(el, arguments[0]); el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true }));'
    WebUI.executeJavaScript(setDateJs, [isoDate])

    WebUI.waitForElementVisible(byXPath('h3_SlotHeading', "//h3[contains(.,'Chọn khung giờ') and contains(.,'" + displayDate + "')]"), timeout)
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/btn_FirstFreeSlot'), timeout)

    String dataTestId = WebUI.getAttribute(findTestObject('Object Repository/UC07_Booking/btn_FirstFreeSlot'), 'data-testid')
    String slotStart = dataTestId.replace('slot-', '')
    WebUI.click(findTestObject('Object Repository/UC07_Booking/btn_FirstFreeSlot'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/div_BookingSummary'), timeout)
    String summaryText = WebUI.getText(findTestObject('Object Repository/UC07_Booking/div_BookingSummary'))
    WebUI.verifyMatch(summaryText, '(?s).*Happy Paws Pet Spa.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*Tắm vệ sinh.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*Milo.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*' + java.util.regex.Pattern.quote(slotStart) + '.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*' + java.util.regex.Pattern.quote(displayDate) + '.*', true)

    WebUI.click(findTestObject('Object Repository/UC07_Booking/btn_ConfirmBooking'))
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/div_BookingSuccess'), timeout)
    String successText = WebUI.getText(findTestObject('Object Repository/UC07_Booking/div_BookingSuccess'))
    WebUI.verifyMatch(successText, '(?s).*Đặt lịch thành công.*', true)
    WebUI.verifyMatch(successText, '(?s).*Milo.*', true)
    WebUI.verifyMatch(successText, '(?s).*Tắm vệ sinh.*', true)
    WebUI.verifyMatch(successText, '(?s).*' + java.util.regex.Pattern.quote(slotStart) + '.*', true)
    WebUI.verifyMatch(successText, '(?s).*' + java.util.regex.Pattern.quote(displayDate) + '.*', true)

    WebUI.click(findTestObject('Object Repository/UC07_Booking/link_ViewMyBookings'))
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/h1_MyBookingsHeading'), timeout)
    String bookingRowXpath = "(//article[@data-testid='booking-row' and contains(.,'Tắm vệ sinh') and contains(.,'Milo') and contains(.,'" + slotStart + "') and contains(.,'" + displayDate + "') and contains(.,'Đã xác nhận')])[1]"
    WebUI.waitForElementVisible(byXPath('row_CreatedBooking', bookingRowXpath), timeout)
} finally {
    WebUI.closeBrowser()
}
