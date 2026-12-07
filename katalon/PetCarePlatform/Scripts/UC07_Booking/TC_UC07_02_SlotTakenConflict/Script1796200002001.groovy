import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject

import java.net.HttpURLConnection
import java.net.URL
import java.nio.charset.StandardCharsets
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter

import com.kms.katalon.core.testobject.ConditionType
import com.kms.katalon.core.testobject.TestObject
import com.kms.katalon.core.util.KeywordUtil
import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

import groovy.json.JsonOutput
import groovy.json.JsonSlurper
import internal.GlobalVariable as GlobalVariable

TestObject byXPath(String name, String xpath) {
    TestObject to = new TestObject(name)
    to.addProperty('xpath', ConditionType.EQUALS, xpath)
    return to
}

Map apiCall(String method, String urlStr, Map payload = null, String cookie = null) {
    HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection()
    conn.setRequestMethod(method)
    conn.setRequestProperty('Accept', 'application/json')
    if (cookie) {
        conn.setRequestProperty('Cookie', cookie)
    }
    if (payload != null) {
        conn.setDoOutput(true)
        conn.setRequestProperty('Content-Type', 'application/json; charset=UTF-8')
        byte[] bytes = JsonOutput.toJson(payload).getBytes(StandardCharsets.UTF_8)
        conn.getOutputStream().withCloseable { it.write(bytes) }
    }
    int status = conn.getResponseCode()
    InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream()
    String body = stream != null ? stream.getText('UTF-8') : '{}'
    String setCookie = conn.getHeaderField('Set-Cookie')
    String sessionCookie = setCookie ? setCookie.split(';')[0] : cookie
    def parsed = body ? new JsonSlurper().parseText(body) : [:]
    return [status: status, body: parsed, cookie: sessionCookie]
}

int timeout = (GlobalVariable.DEFAULT_TIMEOUT ?: 10) as int
String baseUrl = GlobalVariable.BASE_URL.toString()

// Bubble Pet Grooming has 1 staff member (Đỗ Khánh Linh) and operates Tue-Sun (closed Monday).
LocalDate target = LocalDate.now(ZoneId.of('Asia/Ho_Chi_Minh')).plusDays(4)
if (target.getDayOfWeek() == DayOfWeek.MONDAY) {
    target = target.plusDays(1)
}
String isoDate = target.format(DateTimeFormatter.ISO_LOCAL_DATE)
String displayDate = target.format(DateTimeFormatter.ofPattern('dd/MM/yyyy'))

WebUI.openBrowser('')

try {
    WebUI.maximizeWindow()
    WebUI.navigateToUrl("${baseUrl}/login")

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_LoginHeading'), timeout)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Email'), GlobalVariable.OWNER_EMAIL)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Password'), GlobalVariable.OWNER_PASSWORD)
    WebUI.click(findTestObject('Object Repository/UC02_Login/btn_LoginSubmit'))
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_OwnerGreeting'), timeout)

    WebUI.navigateToUrl("${baseUrl}/facilities")
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/h1_FacilitiesHeading'), timeout)
    WebUI.click(findTestObject('Object Repository/UC07_Booking/link_FacilityBubble'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/h2_BookingTitle'), timeout)
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/radio_ServiceTamSay'), timeout)
    WebUI.click(findTestObject('Object Repository/UC07_Booking/radio_ServiceTamSay'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/select_Pet'), timeout)
    WebUI.waitForElementPresent(byXPath('opt_Milo', "//select[@id='petId']/option[contains(.,'Milo')]"), timeout)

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
    WebUI.verifyMatch(summaryText, '(?s).*Bubble Pet Grooming.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*Tắm sấy.*', true)
    WebUI.verifyMatch(summaryText, '(?s).*' + java.util.regex.Pattern.quote(slotStart) + '.*', true)

    // Another pet owner books the exact same slot via API while an.owner still holds the summary open.
    String racerEmail = "katalon.race.${System.currentTimeMillis()}@example.com"
    Map reg = apiCall('POST', "${baseUrl}/api/auth/register", [
        accountType: 'PET_OWNER',
        fullName: 'Khách Cạnh Tranh',
        email: racerEmail,
        phone: '0912345678',
        password: 'Password123',
        passwordConfirmation: 'Password123',
    ])
    if (reg.status != 201) {
        KeywordUtil.markFailedAndStop("Failed to register competing owner via API: HTTP ${reg.status} ${reg.body}")
    }

    Map login = apiCall('POST', "${baseUrl}/api/auth/login", [email: racerEmail, password: 'Password123'])
    if (login.status != 200 || !login.cookie) {
        KeywordUtil.markFailedAndStop("Failed to log in competing owner via API: HTTP ${login.status}")
    }
    String cookie = login.cookie

    Map petRes = apiCall('POST', "${baseUrl}/api/pets", [name: 'Cún Cạnh Tranh', species: 'Chó'], cookie)
    if (petRes.status != 201) {
        KeywordUtil.markFailedAndStop("Failed to create competing pet via API: HTTP ${petRes.status}")
    }
    String racerPetId = petRes.body.data.id

    Map listFac = apiCall('GET', "${baseUrl}/api/facilities")
    def bubble = listFac.body.data.find { it.name == 'Bubble Pet Grooming' }
    if (!bubble) {
        KeywordUtil.markFailedAndStop('Bubble Pet Grooming not found in GET /api/facilities')
    }
    Map facDetail = apiCall('GET', "${baseUrl}/api/facilities/${bubble.id}")
    def svc = facDetail.body.data.services.find { it.name == 'Tắm sấy' }
    if (!svc) {
        KeywordUtil.markFailedAndStop('Service Tắm sấy not found on Bubble Pet Grooming')
    }

    Map raceBooking = apiCall('POST', "${baseUrl}/api/bookings", [
        petId: racerPetId,
        serviceId: svc.id,
        date: isoDate,
        time: slotStart,
    ], cookie)
    if (raceBooking.status != 201) {
        KeywordUtil.markFailedAndStop("Failed to pre-book slot ${slotStart} on ${isoDate} via API: HTTP ${raceBooking.status} ${raceBooking.body}")
    }

    // Now an.owner clicks Confirm Booking on the stale summary and must get SLOT_TAKEN warning.
    WebUI.click(findTestObject('Object Repository/UC07_Booking/btn_ConfirmBooking'))
    WebUI.waitForElementVisible(findTestObject('Object Repository/UC07_Booking/div_SlotTakenWarning'), timeout)
    String warningText = WebUI.getText(findTestObject('Object Repository/UC07_Booking/div_SlotTakenWarning'))
    WebUI.verifyMatch(warningText, '(?s).*' + java.util.regex.Pattern.quote('Khung giờ này vừa có người đặt. Vui lòng chọn khung giờ khác.') + '.*', true)

    WebUI.verifyElementNotPresent(findTestObject('Object Repository/UC07_Booking/div_BookingSummary'), 5)
    WebUI.verifyElementNotPresent(byXPath('btn_TakenSlot', "//button[@data-testid='slot-" + slotStart + "']"), 5)
    WebUI.verifyElementVisible(findTestObject('Object Repository/UC07_Booking/btn_FirstFreeSlot'))
} finally {
    WebUI.closeBrowser()
}
