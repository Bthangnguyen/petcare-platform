import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject

import java.util.regex.Pattern

import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

import internal.GlobalVariable as GlobalVariable

int timeout = (GlobalVariable.DEFAULT_TIMEOUT ?: 10) as int

WebUI.openBrowser('')

try {
    WebUI.maximizeWindow()
    WebUI.navigateToUrl("${GlobalVariable.BASE_URL}/login")

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_LoginHeading'), timeout)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Email'), GlobalVariable.OWNER_EMAIL)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Password'), GlobalVariable.OWNER_PASSWORD)
    WebUI.click(findTestObject('Object Repository/UC02_Login/btn_LoginSubmit'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_OwnerGreeting'), timeout)
    WebUI.verifyElementText(findTestObject('Object Repository/UC02_Login/h1_OwnerGreeting'), "Xin chào, ${GlobalVariable.OWNER_FULL_NAME}")
    WebUI.verifyElementVisible(findTestObject('Object Repository/UC02_Login/btn_Logout'))
    WebUI.verifyElementText(findTestObject('Object Repository/UC02_Login/span_UserName'), GlobalVariable.OWNER_FULL_NAME)
    WebUI.verifyMatch(WebUI.getUrl(), '^' + Pattern.quote(GlobalVariable.BASE_URL.toString()) + '/?$', true)
} finally {
    WebUI.closeBrowser()
}
