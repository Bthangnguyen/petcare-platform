import static com.kms.katalon.core.testobject.ObjectRepository.findTestObject

import com.kms.katalon.core.webui.keyword.WebUiBuiltInKeywords as WebUI

import internal.GlobalVariable as GlobalVariable

int timeout = (GlobalVariable.DEFAULT_TIMEOUT ?: 10) as int

WebUI.openBrowser('')

try {
    WebUI.maximizeWindow()
    WebUI.navigateToUrl("${GlobalVariable.BASE_URL}/login")

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/h1_LoginHeading'), timeout)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Email'), GlobalVariable.OWNER_EMAIL)
    WebUI.setText(findTestObject('Object Repository/UC02_Login/input_Password'), GlobalVariable.WRONG_PASSWORD)
    WebUI.click(findTestObject('Object Repository/UC02_Login/btn_LoginSubmit'))

    WebUI.waitForElementVisible(findTestObject('Object Repository/UC02_Login/div_ErrorAlert'), timeout)
    WebUI.verifyElementText(findTestObject('Object Repository/UC02_Login/div_ErrorAlert'), 'E-mail hoặc mật khẩu không đúng.')
    WebUI.verifyElementVisible(findTestObject('Object Repository/UC02_Login/h1_LoginHeading'))
    WebUI.verifyMatch(WebUI.getUrl(), '.*/login.*', true)
    WebUI.verifyElementNotPresent(findTestObject('Object Repository/UC02_Login/btn_Logout'), 2)
} finally {
    WebUI.closeBrowser()
}
