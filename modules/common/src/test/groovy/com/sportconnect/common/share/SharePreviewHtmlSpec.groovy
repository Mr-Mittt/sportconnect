package com.sportconnect.common.share

import spock.lang.Specification
import spock.lang.Unroll

class SharePreviewHtmlSpec extends Specification {

    def "user text is escaped in every tag, so a crafted post cannot add markup"() {
        given:
        def card = new SharePreviewHtml.Card('"><script>alert(1)</script>', "a & b 'c' <b>", 'https://x.vn/p?a=1&b="2"', 'https://x.vn/i.png')

        when:
        def html = SharePreviewHtml.render(card)

        then:
        !html.contains('<script>')
        !html.contains('<b>')
        html.contains('&quot;&gt;&lt;script&gt;')
        html.contains('a &amp; b &#39;c&#39; &lt;b&gt;')
        html.contains('a=1&amp;b=&quot;2&quot;')
    }

    def "the page carries the card tags, noindex and an absolute image"() {
        when:
        def html = SharePreviewHtml.render(new SharePreviewHtml.Card('T', 'D', 'https://x.vn/posts/1', 'https://x.vn/earth.png'))

        then:
        html.contains('<meta property="og:title" content="T">')
        html.contains('<meta property="og:description" content="D">')
        html.contains('<meta property="og:image" content="https://x.vn/earth.png">')
        html.contains('<meta property="og:url" content="https://x.vn/posts/1">')
        html.contains('<meta name="twitter:card" content="summary">')
        html.contains('<meta name="robots" content="noindex, nofollow">')
    }

    @Unroll
    def "excerpt(#text, #max) = #expected"() {
        expect:
        SharePreviewHtml.excerpt(text, max) == expected

        where:
        text               | max || expected
        null               | 10  || ''
        '  a \n\t b  '     | 10  || 'a b'
        'abcdefghij'       | 10  || 'abcdefghij'
        'abcdefghijk'      | 10  || 'abcdefghi…'
        'x\u0000y'         | 10  || 'x y'
    }

    def "excerpt never cuts an emoji in half"() {
        given:
        def text = '😀' * 5

        expect:
        SharePreviewHtml.excerpt(text, 3) == '😀😀…'
    }

    def "PublicBaseUrl drops trailing slashes, builds absolute addresses and refuses an empty value"() {
        expect:
        new PublicBaseUrl('https://yoursport.vn//').root() == 'https://yoursport.vn'
        new PublicBaseUrl('https://yoursport.vn/').absolute('/posts/1') == 'https://yoursport.vn/posts/1'

        when:
        new PublicBaseUrl(' ')

        then:
        thrown(IllegalStateException)
    }
}
